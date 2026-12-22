vi.mock("@/modules/api-usage/provider-config",()=>({textAIKey:async()=>process.env.OPENAI_API_KEY?.trim(),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],checkedAt:null,dailyLimitUSD:.25,dailyUsedUSD:0,revision:0,workspaceId:null})}));
vi.mock("@/modules/api-usage/server",()=>({aiProviderPolicy:vi.fn(async()=>({enabled:true,model:"gpt-6-luna",fallbackToInternal:true,dailyRequestLimit:50,revision:1})),openAIFetch:vi.fn((_scope:unknown,path:string,init:RequestInit)=>fetch("https://api.openai.com/v1/"+path,init))}));
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./tools", () => ({ ASSISTANT_TOOL_DEFINITIONS: [{name:"query_hub"},{name:"get_hub_capabilities"},{name:"get_platform_guide"},{name:"get_client_notion_access"},{name:"search_clients"},{name:"audit_client_financials"},{name:"create_support_ticket"}], executeAssistantTool: vi.fn() }));
import { runFortunoAssistant, formatFortunoAnswer, OpenAIRequestError } from "./openai";
import { executeAssistantTool } from "./tools";
import type { AssistantMember } from "./auth";
const member: AssistantMember = { id: "m", userId: "u", organizationId: "o", role: "OPERATOR", isTeamLeader: false,
  teamMemberUserIds: [], user: { id: "u", name: "Teste", email: "test@example.test" } };
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("OPENAI_API_KEY", "fake-test-key"); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function request(history?: Parameters<typeof runFortunoAssistant>[0]["history"],prompt="Teste") {
  return runFortunoAssistant({ context: { member, conversationId: "c" }, prompt, files: [], previousResponseId: "old", history });
}
function response(body: unknown, headers?: HeadersInit) { return new Response(JSON.stringify(body), { headers }); }
function toolCall(id: string, name = "audit_client_financials", args = '{"client_id":"client1"}') {
  return response({ id, output: [{ type: "function_call", call_id: `call_${id}`, name, arguments: args }] });
}
function payload(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, index: number) {
  return JSON.parse(String(fetchMock.mock.calls[index][1]?.body));
}
describe("limites da OpenAI na assistente", () => {
  it("não repete 429 e preserva diagnóstico sem expor erro bruto", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ error: {
      message: "Rate limit reached for organization org-private", code: "rate_limit_exceeded",
    } }), { status: 429, headers: { "retry-after": "30", "x-request-id": "req_test" } }));
    vi.stubGlobal("fetch", fetchMock);
    const error = await request().catch((error: unknown) => error) as OpenAIRequestError;
    expect(error).toBeInstanceOf(OpenAIRequestError); expect(error.message).toContain("30 segundo");
    expect(JSON.stringify(error)).not.toContain("org-private");
    expect(error.details).toMatchObject({ kind: "rate_limit", code: "rate_limit_exceeded", requestId: "req_test" });
    expect(error.usage?.requests).toBe(1); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(["insufficient_quota", "credit_balance_exhausted", "project_spend_limit_exceeded", "organization_spend_limit_exceeded", "organization_usage_limit_exceeded"])("não trata %s como temporário nem reenvia", async (code) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ error: { code } }), { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const error = await request().catch((error: unknown) => error) as OpenAIRequestError;
    expect(error.details.kind).not.toBe("rate_limit"); expect(error.message).not.toContain("Aguarde");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("não reusa cadeia antiga nem tenta recuperar respostas antigas", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response({ id: "new", output_text: "Olá!" }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await request([{ role: "USER", content: "Como funciona?" }, { role: "ASSISTANT", content: "Assim..." }])).text).toBe("Olá!");
    expect(fetchMock).toHaveBeenCalledTimes(1); expect(payload(fetchMock, 0).previous_response_id).toBeUndefined();
    expect(payload(fetchMock, 0).input[0]).toEqual({ role: "user", content: "Como funciona?" });
  });
});

describe("contexto e consultas limitados por pergunta", () => {
  it("compacta resultados, preserva totais e continua somente a resposta atual", async () => {
    vi.mocked(executeAssistantTool).mockResolvedValue({ count: 200, amount: 45678.90,
      items: Array.from({ length: 200 }, (_, id) => ({ id, description: "Despesa".repeat(100), amount: 1 })) } as never);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(toolCall("current"))
      .mockResolvedValueOnce(response({ id: "final", output_text: "Auditoria preliminar." }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await request(); const second = payload(fetchMock, 1);
    expect(second.previous_response_id).toBe("current"); expect(second.input[0].output.length).toBeLessThanOrEqual(12000);
    const data = JSON.parse(second.input[0].output);
    expect(data.data.count).toBe(200); expect(data.data.amount).toBe(45678.90); expect(data.contextLimits.truncated).toBe(true);
    expect(result.consultedClientIds).toEqual(["client1"]);
  });
  it("reaproveita a mesma consulta em uma pergunta sem duplicar efeitos", async () => {
    vi.mocked(executeAssistantTool).mockResolvedValue({ code: "SUP-123" } as never);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(toolCall("one", "create_support_ticket", '{"subject":"Teste","priority":"LOW"}'))
      .mockResolvedValueOnce(toolCall("two", "create_support_ticket", '{"priority":"LOW","subject":"Teste"}'))
      .mockResolvedValueOnce(response({ id: "final", output_text: "Chamado criado." }));
    vi.stubGlobal("fetch", fetchMock); await request(undefined,"Crie um chamado de suporte");
    expect(executeAssistantTool).toHaveBeenCalledTimes(1);
    expect(JSON.parse(payload(fetchMock, 2).input[0].output).reused).toBe(true);
    expect(payload(fetchMock, 2).tool_choice).toBe("none");
  });
  it("registra tokens reais de todas as etapas sem guardar prompts", async () => {
    vi.mocked(executeAssistantTool).mockResolvedValue([]);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ id: "one", usage: {
      input_tokens: 100, output_tokens: 10, total_tokens: 110, input_tokens_details: { cached_tokens: 20 },
    }, output: [{ type: "function_call", call_id: "call", name: "search_clients", arguments: "{}" }] }, { "x-request-id": "req_one" }))
      .mockResolvedValueOnce(response({ id: "two", output_text: "Resposta", usage: {
        input_tokens: 150, output_tokens: 15, total_tokens: 165,
      } }, { "x-request-id": "req_two" }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await request()).usage).toEqual({ model: "gpt-6-luna", requests: 2, inputTokens: 250,
      outputTokens: 25, totalTokens: 275, cachedInputTokens: 20, requestIds: ["req_one", "req_two"] });
  });
  it("mantém consumo parcial ao falhar numa continuação sem reenviar", async () => {
    vi.mocked(executeAssistantTool).mockResolvedValue([]);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(response({ id: "one", usage: { input_tokens: 100, total_tokens: 100 },
      output: [{ type: "function_call", call_id: "call", name: "search_clients", arguments: "{}" }] }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "credit_balance_exhausted" } }), { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const error = await request().catch((error: unknown) => error) as OpenAIRequestError;
    expect(error.usage).toMatchObject({ requests: 2, inputTokens: 100 }); expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("limita a quatro etapas de ferramentas e exige resposta final", async () => {
    vi.mocked(executeAssistantTool).mockResolvedValue([]);
    const fetchMock = vi.fn<typeof fetch>();
    for (let i = 0; i < 5; i += 1) fetchMock.mockResolvedValueOnce(toolCall(`r${i}`, "search_clients", JSON.stringify({ query: `q${i}` })));
    vi.stubGlobal("fetch", fetchMock);
    await expect(request()).rejects.toThrow("etapas demais");
    expect(executeAssistantTool).toHaveBeenCalledTimes(4); expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(payload(fetchMock, 4).tool_choice).toBe("none");
  });
  it("limita o conjunto das saídas mesmo com múltiplas ferramentas em cada etapa", async () => {
    vi.mocked(executeAssistantTool).mockResolvedValue({ count: 100,
      items: Array.from({ length: 100 }, (_, i) => ({ id: String(i), description: "z".repeat(600) })) } as never);
    const fetchMock = vi.fn<typeof fetch>();
    for (let i = 0; i < 5; i += 1) {
      fetchMock.mockResolvedValueOnce(response({ id: `r${i}`, output: Array.from({ length: 4 }, (_, j) => ({
        type: "function_call", call_id: `c${i}_${j}`, name: "search_clients", arguments: JSON.stringify({ query: `q${i}_${j}` }),
      })) }));
    }
    vi.stubGlobal("fetch", fetchMock);
    await expect(request()).rejects.toThrow("etapas demais");
    const outputs = fetchMock.mock.calls.slice(1).flatMap((_call, i) => payload(fetchMock, i + 1).input);
    expect(outputs.reduce((sum, item) => sum + item.output.length, 0)).toBeLessThanOrEqual(24000);
    expect(payload(fetchMock, fetchMock.mock.calls.length - 1).tool_choice).toBe("none");
  });
});

describe("apresentação opcional de resposta interna",()=>{
 it("faz só uma chamada sem ferramentas com o modelo escolhido e limite de saída",async()=>{
  const remote=vi.fn<typeof fetch>().mockResolvedValue(response({id:"formatted",output_text:"R$ 100 · consulta parcial",usage:{input_tokens:80,output_tokens:10}}));vi.stubGlobal("fetch",remote);
  const result=await formatFortunoAnswer("R$ 100 · consulta parcial",{member,conversationId:"c"});
  const sent=payload(remote,0);
  expect(result.usage).toMatchObject({model:"gpt-6-luna",requests:1,inputTokens:80});
  expect(sent).toMatchObject({model:"gpt-6-luna",store:false,max_output_tokens:1200,reasoning:{effort:"none"}});
  expect(sent.tools).toBeUndefined();expect(remote).toHaveBeenCalledTimes(1);
 });
});

describe("preservação da resposta na apresentação",()=>{
 it("envia a resposta inteira, incluindo ressalvas após 600 caracteres",async()=>{
  const original="Instrução útil. ".repeat(120)+"\nFonte: base interna. Não altera lançamentos.";
  const remote=vi.fn<typeof fetch>().mockResolvedValue(response({id:"complete",output_text:original,status:"completed"}));vi.stubGlobal("fetch",remote);
  await formatFortunoAnswer(original,{member,conversationId:"c"});
  expect(JSON.parse(payload(remote,0).input[0].content)).toEqual({respostaConsultada:original});
 });
 it("recusa texto acima do limite antes de gastar tokens, sem enviar um recorte",async()=>{
  const remote=vi.fn<typeof fetch>();vi.stubGlobal("fetch",remote);
  await expect(formatFortunoAnswer("x".repeat(14001),{member,conversationId:"c"})).rejects.toThrow("sem cortes");
  expect(remote).not.toHaveBeenCalled();
 });
 it("não mostra um recorte se a geração atingir o limite de saída",async()=>{
  const remote=vi.fn<typeof fetch>().mockResolvedValue(response({id:"partial",output_text:"Um recorte",status:"incomplete",usage:{input_tokens:100,output_tokens:1200,total_tokens:1300}}));vi.stubGlobal("fetch",remote);
  await expect(formatFortunoAnswer("Original completo com ressalvas.",{member,conversationId:"c"})).rejects.toThrow("não concluiu");
  expect(remote).toHaveBeenCalledTimes(1);
 });
});


it("IA aciona leitura privada do Notion sem receber credenciais no resultado da ferramenta",async()=>{
 const fetchMock=vi.fn<typeof fetch>().mockResolvedValueOnce(toolCall("private","get_client_notion_access",'{"client_id":"client1","query":"Banco"}')).mockResolvedValueOnce(response({id:"done",output_text:"Encontrei os dados consultados abaixo."}));
 vi.stubGlobal("fetch",fetchMock);vi.mocked(executeAssistantTool).mockResolvedValue({client:{id:"client1",name:"Cliente",document:null,serviceAliases:null},queriedAt:"agora",sourceUrl:"https://notion.so/example",notices:[],sections:[{title:"Banco",text:"senha: SEGREDO_PRIVADO",url:"https://notion.so/example"}]});
 const result=await request([],"Busque os dados do banco no Notion");expect(result.text).toContain("SEGREDO_PRIVADO");expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("SEGREDO_PRIVADO");expect(result.toolEvents[0]).toMatchObject({name:"get_client_notion_access",ok:true});
});

it("IA consulta o módulo pedido sem tentar alterar filtros visuais",async()=>{
 const args={area:"meetings",query:"Quais reuniões tenho hoje?",period_start:"2026-12-15",period_end:"2026-12-15",client_id:"",search_term:"",record_id:"",status:"",offset:0};
 vi.mocked(executeAssistantTool).mockResolvedValue({total:1,items:[{title:"Alinhamento",startsAt:"2026-12-15T12:00Z"}]} as never);
 const remote=vi.fn<typeof fetch>().mockResolvedValueOnce(toolCall("read","query_hub",JSON.stringify(args))).mockResolvedValueOnce(response({id:"done",output_text:"Você tem o Alinhamento hoje."}));
 vi.stubGlobal("fetch",remote);
 expect((await request([],"Quais reuniões tenho hoje?")).text).toContain("Alinhamento");
 expect(payload(remote,0).tool_choice).toBe("required");
 expect(payload(remote,0).instructions).toContain("nunca tente mudar filtros visuais");
 expect(executeAssistantTool).toHaveBeenCalledWith(expect.anything(),"query_hub",JSON.stringify(args));
});
it("um guia de uso não comprova que a IA consultou registros reais",async()=>{
 vi.mocked(executeAssistantTool).mockResolvedValue({guide:"Use a aba"} as never);
 const remote=vi.fn<typeof fetch>().mockResolvedValueOnce(toolCall("guide","get_platform_guide",'{"topic":"tarefas"}')).mockResolvedValueOnce(response({id:"unfounded",output_text:"Não há tarefas."}));
 vi.stubGlobal("fetch",remote);
 await expect(request([],"Quantas tarefas estão abertas hoje?")).rejects.toThrow("não consultou");
 expect(payload(remote,1).tool_choice).toBe("required");
});

it("permite pedir confirmação após uma busca de cliente sem inventar dados operacionais",async()=>{
 vi.mocked(executeAssistantTool).mockResolvedValue([]);
 const remote=vi.fn<typeof fetch>().mockResolvedValueOnce(toolCall("clients","search_clients",'{"query":"Empresa Exemplo"}')).mockResolvedValueOnce(response({id:"clarify",output_text:"Não localizei esse cliente. Pode confirmar o nome?"}));
 vi.stubGlobal("fetch",remote);expect((await request([],"Quais tarefas do cliente Empresa Exemplo?")).text).toContain("Pode confirmar");
});
