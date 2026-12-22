vi.mock("@/modules/api-usage/provider-config",()=>({textAIKey:async()=>process.env.OPENAI_API_KEY?.trim(),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],checkedAt:null,dailyLimitUSD:.25,dailyUsedUSD:0,revision:0,workspaceId:null})}));
import {beforeEach,describe,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({access:vi.fn(),meeting:vi.fn(),fathom:vi.fn(),manual:vi.fn(),cache:vi.fn(),summary:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{fathomRecording:{findFirst:m.fathom},meetingRecording:{findFirst:m.manual}}}));
vi.mock("@/modules/meetings/auth",()=>{class MeetingError extends Error{constructor(message:string,public status:number){super(message);}}return {MeetingError,meetingAccess:m.access,findMeeting:m.meeting,meetingFailure:(error:InstanceType<typeof MeetingError>)=>Response.json({error:error.message},{status:error.status||400})};});
vi.mock("@/modules/ai/artifacts",()=>({aiFingerprint:vi.fn(()=>"fingerprint"),withAIArtifact:m.cache}));
vi.mock("@/modules/meetings/report-ai",()=>({summarizeMeetingPart:m.summary}));
import {POST} from "./route";
import {MeetingError} from "@/modules/meetings/auth";
const result={summary:"Resumo",topics:[{title:"Pauta",points:["Registro"]}],decisions:[],pending:[],nextSteps:[]};
const request=(source="MANUAL")=>new Request("http://localhost/api/meetings/transcript-organization",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({meetingId:"meeting",recordingId:"recording",source})});
beforeEach(()=>{vi.resetAllMocks();m.access.mockResolvedValue({member:{organizationId:"org",userId:"user"}});m.meeting.mockResolvedValue({id:"meeting",title:"Reunião"});m.manual.mockResolvedValue({transcript:"Fala registrada."});m.fathom.mockResolvedValue({transcript:"Fala do Fathom."});m.cache.mockImplementation(async (_org,_kind,_hash,generate)=>({result:await generate(),cached:false}));m.summary.mockResolvedValue(result);});
describe("organização de transcrição",()=>{
 it.each(["MANUAL","FATHOM"])("revalida a reunião e limita a gravação à reunião autorizada (%s)",async source=>{
  const response=await POST(request(source));expect(response.status).toBe(200);
  expect(m.access).toHaveBeenCalledWith("MEETINGS","canView");
  expect(m.meeting).toHaveBeenCalledWith({organizationId:"org",userId:"user"},"meeting");
  expect((source==="MANUAL"?m.manual:m.fathom)).toHaveBeenCalledWith({where:{id:"recording",meetingId:"meeting"},select:{transcript:true}});
  expect(m.summary).toHaveBeenCalledWith(expect.any(String),false,{organizationId:"org",userId:"user",feature:"MEETING_ORGANIZATION"});
  expect((await response.json()).result).toEqual(result);
 });
 it("não lê transcrição nem aciona IA sem acesso à reunião",async()=>{
  m.meeting.mockRejectedValue(new MeetingError("Sem acesso",403));expect((await POST(request())).status).toBe(403);
  expect(m.manual).not.toHaveBeenCalled();expect(m.summary).not.toHaveBeenCalled();
 });
 it("resultado salvo não gera nova chamada",async()=>{
  m.cache.mockResolvedValue({result,cached:true});expect((await (await POST(request())).json()).cached).toBe(true);expect(m.summary).not.toHaveBeenCalled();
 });
 it("não envia transcrição ausente ou acima do limite",async()=>{
  m.manual.mockResolvedValue({transcript:""});expect((await POST(request())).status).toBe(409);
  m.manual.mockResolvedValue({transcript:"a".repeat(160001)});expect((await POST(request())).status).toBe(400);
  expect(m.cache).not.toHaveBeenCalled();expect(m.summary).not.toHaveBeenCalled();
 });
});
