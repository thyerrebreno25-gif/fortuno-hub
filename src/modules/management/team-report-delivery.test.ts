
import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({query:vi.fn(),execute:vi.fn(),member:vi.fn(),permissions:vi.fn(),build:vi.fn(),image:vi.fn(),token:vi.fn(),space:vi.fn(),upload:vi.fn(),post:vi.fn(),audit:vi.fn()}));
vi.mock("@/lib/prisma",()=>{const tx={$queryRaw:m.query,$executeRaw:m.execute,auditLog:{create:m.audit}};return {prisma:{...tx,$transaction:(fn:(t:typeof tx)=>unknown)=>fn(tx),organizationMember:{findFirst:m.member}}};});
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("./operator-report-server",()=>({buildOperatorDayReport:m.build}));
vi.mock("./team-report-image",()=>({createTeamReportImage:m.image}));
vi.mock("./operator-report-google",()=>({reportChatAccessToken:m.token,readReportSpace:m.space,validReportSpace:(v:string)=>/^spaces\/[A-Za-z0-9_-]+$/.test(v)}));
vi.mock("./operator-report-delivery",async original=>({...await original<typeof import("./operator-report-delivery")>(),uploadReportAttachment:m.upload,postReportPdf:m.post}));
import {processDailyTeamReports,teamChatRequestId,saveTeamReportConfig} from "./team-report-delivery";
import {teamFixture} from "./__fixtures__/team-report";
import {teamReportSnapshot,type ReportTeam} from "./team-report-model";
const config=(team:ReportTeam="Elite do Fluxo")=>({organizationId:"org",team,revision:"rev",configuredById:"master",destinationName:"Grupo do time",spaceName:team==="Elite do Fluxo"?"spaces/elite":"spaces/forca",enabled:true,updatedAt:new Date("2026-12-10T12:00Z")});
const delivery=()=>({snapshot:teamReportSnapshot(teamFixture,"Elite do Fluxo"),imageBase64:null,attachmentRef:null});
beforeEach(()=>{vi.resetAllMocks();m.query.mockResolvedValue([]);m.execute.mockResolvedValue(1);m.member.mockResolvedValue({id:"m",organizationId:"org",userId:"master",role:"MASTER"});m.permissions.mockResolvedValue(Object.fromEntries(["MANAGEMENT","WHATSAPP","OPERATIONS","DAILY_ACTIVITIES","SERVICE_CENTER"].map(k=>[k,{canView:true,canManage:true,canExport:true}])));m.build.mockResolvedValue(teamFixture);m.image.mockResolvedValue(new Uint8Array([137,80,78,71]));m.upload.mockResolvedValue({attachmentUploadToken:"ref"});m.token.mockResolvedValue("token");m.post.mockResolvedValue(undefined);m.space.mockResolvedValue({name:"spaces/elite",displayName:"Nome confirmado"});});
it("only schedules at 13h or later on weekdays",async()=>{await processDailyTeamReports(new Date("2026-12-11T15:59:59Z"));await processDailyTeamReports(new Date("2026-12-12T16:00Z"));expect(m.query).not.toHaveBeenCalled();});
it("sends one team-only PNG without a dashboard and keeps a distinct delivery identity",async()=>{
 m.query.mockResolvedValueOnce([config()]).mockResolvedValueOnce([]).mockResolvedValueOnce([delivery()]);
 await processDailyTeamReports(new Date("2026-12-11T16:00Z"));
 expect(m.image.mock.calls[0][0].rows).toHaveLength(5);expect(JSON.stringify(m.image.mock.calls)).not.toMatch(/Pedro Duarte|Outra pessoa|PRIVATE/);
 expect(m.post).toHaveBeenCalledWith("token","spaces/elite",expect.stringContaining("Elite do Fluxo"),{attachmentUploadToken:"ref"},teamChatRequestId("org","Elite do Fluxo","2026-12-11"));
 expect(m.post.mock.calls[0][2]).not.toMatch(/http|dashboard|gestão/);
 expect(teamChatRequestId("org","Elite do Fluxo","2026-12-11")).not.toBe(teamChatRequestId("org","Força Tática Financeira","2026-12-11"));
 expect(m.member.mock.calls[0][0].where).toMatchObject({active:true,organizationId:"org"});
});
it.each(["SENT","changed","claimed"])("does not duplicate a sent, retargeted or concurrently claimed delivery: %s",async mode=>{
 const existing=mode==="changed"?{status:"FAILED",configRevision:"other",snapshot:teamFixture}:{status:mode==="SENT"?"SENT":"SENDING",configRevision:"rev",snapshot:teamFixture};
 m.query.mockResolvedValueOnce([config()]).mockResolvedValueOnce([existing]).mockResolvedValueOnce([]);
 await processDailyTeamReports(new Date("2026-12-11T16:05Z"));expect(m.post).not.toHaveBeenCalled();expect(m.upload).not.toHaveBeenCalled();
});
it("reuses the frozen image, attachment and request id after an uncertain send",async()=>{
 const frozen={...delivery(),imageBase64:"aW1hZ2U=",attachmentRef:{attachmentUploadToken:"frozen"}};
 m.query.mockResolvedValueOnce([config()]).mockResolvedValueOnce([{status:"FAILED",configRevision:"rev",snapshot:frozen.snapshot}]).mockResolvedValueOnce([frozen]);
 m.post.mockRejectedValueOnce(Error("private-token"));
 await processDailyTeamReports(new Date("2026-12-11T16:05Z"));const id=m.post.mock.calls[0][4];
 expect(m.execute.mock.calls.at(-1)?.[0].strings.join("")).toContain("status='FAILED'");expect(JSON.stringify(m.execute.mock.calls)).not.toContain("private-token");
 m.query.mockResolvedValueOnce([config()]).mockResolvedValueOnce([{status:"FAILED",configRevision:"rev",snapshot:frozen.snapshot}]).mockResolvedValueOnce([frozen]);
 await processDailyTeamReports(new Date("2026-12-11T16:10Z"));expect(m.post.mock.calls[1][4]).toBe(id);expect(m.image).not.toHaveBeenCalled();expect(m.upload).not.toHaveBeenCalled();expect(m.build).not.toHaveBeenCalled();
});
it("stops before uploading when the configuration is disabled during generation",async()=>{
 m.query.mockResolvedValueOnce([config()]).mockResolvedValueOnce([]).mockResolvedValueOnce([delivery()]);
 m.execute.mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
 await processDailyTeamReports(new Date("2026-12-11T16:00Z"));expect(m.upload).not.toHaveBeenCalled();expect(m.post).not.toHaveBeenCalled();
});
it("does not send if current access to a previously exported module was removed",async()=>{
 m.permissions.mockResolvedValueOnce({MANAGEMENT:{canView:true,canManage:true,canExport:true},WHATSAPP:{canView:false}});
 m.query.mockResolvedValueOnce([config()]).mockResolvedValueOnce([{status:"FAILED",configRevision:"rev",snapshot:teamFixture}]);
 await processDailyTeamReports(new Date("2026-12-11T16:00Z"));expect(m.post).not.toHaveBeenCalled();
});
it("verifies the destination with Google and rejects sharing the same group between teams",async()=>{
 m.query.mockResolvedValueOnce([{team:"Força Tática Financeira"}]);
 await expect(saveTeamReportConfig({organizationId:"org",userId:"master",team:"Elite do Fluxo",spaceName:"spaces/elite",enabled:true})).rejects.toThrow("grupo diferente");
 expect(m.space).toHaveBeenCalledWith("token","spaces/elite");expect(m.post).not.toHaveBeenCalled();expect(m.audit).not.toHaveBeenCalled();
});
