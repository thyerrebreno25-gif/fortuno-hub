vi.mock("@/modules/api-usage/provider-config",()=>({textAIKey:async()=>process.env.OPENAI_API_KEY?.trim(),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],checkedAt:null,dailyLimitUSD:.25,dailyUsedUSD:0,revision:0,workspaceId:null})}));
vi.mock("@/modules/api-usage/server",()=>({aiProviderPolicy:vi.fn(async()=>({enabled:true,model:"gpt-6-luna"})),openAIFetch:vi.fn((_s:unknown,_p:string,init:RequestInit)=>fetch("https://example.invalid/responses",init))}));
vi.mock("./tools",()=>({ASSISTANT_TOOL_DEFINITIONS:[{name:"query_hub"}],executeAssistantTool:vi.fn()}));
import {afterEach,beforeEach,it,expect,vi} from "vitest";
import {runFortunoAssistant} from "./openai";
import {executeAssistantTool} from "./tools";
import type {AssistantMember} from "./auth";
const member={userId:"master",organizationId:"org",role:"MASTER",user:{id:"master",name:"Teste"}} as AssistantMember;
const filters={area:"tasks",client_id:"",query:"Quantas tarefas abertas hoje?",period_start:"2026-12-16",period_end:"2026-12-16",status:"PENDING",search_term:"",record_id:"",offset:0,responsible_name:""};
const messages=[{role:"USER",content:filters.query},{role:"ASSISTANT",content:"185 abertas hoje.",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:filters,queryContext:{area:"tasks",total:185,filters,period:{start:"2026-12-16",end:"2026-12-16"}}}]}}];
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("OPENAI_API_KEY","test");});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("continuação consulta novamente com o mesmo período e situação, trocando somente a pessoa",async()=>{
 const remote=vi.fn<typeof fetch>()
 .mockResolvedValueOnce(new Response(JSON.stringify({id:"one",output:[{type:"function_call",name:"query_hub",call_id:"call",arguments:JSON.stringify({...filters,status:"COMPLETED",search_term:"Eduarda",period_start:"",period_end:""})}]})))
 .mockResolvedValueOnce(new Response(JSON.stringify({id:"two",output_text:"A Eduarda tem 13 atividades abertas hoje."})));
 vi.stubGlobal("fetch",remote);
 vi.mocked(executeAssistantTool).mockResolvedValue({area:"tasks",total:13,items:[],filters:{...filters,responsible_name:"Eduarda Rocha"},period:{start:"2026-12-16",end:"2026-12-16"},queriedAt:"2026-12-16T12:00Z"} as never);
 const result=await runFortunoAssistant({context:{member,conversationId:"c"},prompt:"E a Eduarda?",history:messages,files:[]});
 expect(JSON.parse(vi.mocked(executeAssistantTool).mock.calls[0][2])).toMatchObject({status:"PENDING",responsible_name:"eduarda",period_start:"2026-12-16",search_term:""});
 const first=JSON.parse(String(remote.mock.calls[0][1]?.body));
 expect(first.tool_choice).toBe("required");expect(first.reasoning.effort).toBe("medium");
 expect(result.toolEvents[0]).toMatchObject({queryContext:{total:13,filters:{responsible_name:"Eduarda Rocha"}}});
});
it("não aceita repetir um número do histórico sem nova leitura na continuação",async()=>{
 const remote=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({id:"one",output_text:"Ela tem 185 atividades."})));
 vi.stubGlobal("fetch",remote);
 await expect(runFortunoAssistant({context:{member,conversationId:"c"},prompt:"E a Eduarda?",history:messages,files:[]})).rejects.toThrow("não consultou");
});
it("cumprimento usa a IA sem obrigar consulta nem reenviar os números como resposta",async()=>{
 const remote=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({id:"one",output_text:"Oi! Tudo certo, e por aí?"})));
 vi.stubGlobal("fetch",remote);
 const result=await runFortunoAssistant({context:{member,conversationId:"c"},prompt:"Oi, tudo bem?",history:messages,files:[]});
 expect(result.text).toBe("Oi! Tudo certo, e por aí?");expect(executeAssistantTool).not.toHaveBeenCalled();
 const first=JSON.parse(String(remote.mock.calls[0][1]?.body));expect(first.tool_choice).toBeUndefined();expect(first.instructions).toContain("não é um formulário");
});

it("uma consulta a outra aba não serve como prova de quantidade de tarefas",async()=>{
 const remote=vi.fn<typeof fetch>()
 .mockResolvedValueOnce(new Response(JSON.stringify({id:"one",output:[{type:"function_call",name:"query_hub",call_id:"call",arguments:JSON.stringify({...filters,area:"email"})}]})))
 .mockResolvedValueOnce(new Response(JSON.stringify({id:"two",output_text:"Não há tarefas abertas."})));
 vi.stubGlobal("fetch",remote);
 vi.mocked(executeAssistantTool).mockResolvedValue({area:"email",total:0,items:[]} as never);
 await expect(runFortunoAssistant({context:{member,conversationId:"c"},prompt:"Quantas tarefas abertas hoje?",history:[],files:[]})).rejects.toThrow("não consultou");
 expect(JSON.parse(String(remote.mock.calls[1][1]?.body)).tool_choice).toBe("required");
});
