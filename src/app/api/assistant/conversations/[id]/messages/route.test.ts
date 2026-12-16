vi.mock("@/modules/assistant/history",()=>({assistantIsDeleted:vi.fn(async()=>false),deletedAssistantIds:vi.fn(async()=>[])}));
vi.mock("@/modules/api-usage/server",()=>({aiProviderPolicy:vi.fn(async()=>({enabled:true,model:"gpt-6-luna",fallbackToInternal:true,dailyRequestLimit:50,revision:1})),openAIFetch:vi.fn((_scope:unknown,path:string,init:RequestInit)=>fetch("https://api.openai.com/v1/"+path,init))}));
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openAIRequestError } from "@/modules/assistant/openai-errors";

const mocks = vi.hoisted(() => ({
  db: { assistantConversation: { findFirst: vi.fn(), update: vi.fn() }, assistantMessage: { create: vi.fn() }, $transaction: vi.fn() },
  member: vi.fn(), client: vi.fn(), clients:vi.fn(), reserve:vi.fn(), permissions:vi.fn(), run: vi.fn(), inspect: vi.fn(), upload: vi.fn(), ticket: vi.fn(), execute: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/modules/assistant/auth", () => ({ getAssistantMember: mocks.member, findAssistantClient: mocks.client, listAssistantClients:mocks.clients }));
vi.mock("@/modules/assistant/files", () => ({ inspectAssistantFile: mocks.inspect, uploadAssistantFileToOpenAI: mocks.upload }));
vi.mock("@/modules/assistant/tools", () => ({ createAssistantSupportTicket: mocks.ticket, executeAssistantTool: mocks.execute }));
vi.mock("@/modules/assistant/openai", async () => ({
  OpenAIRequestError: (await import("@/modules/assistant/openai-errors")).OpenAIRequestError, runFortunoAssistant: mocks.run,
}));
vi.mock("@/modules/assistant/ai-budget",()=>({reserveAssistantAI:mocks.reserve}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:mocks.permissions}));
import { POST } from "./route";

const usage = { model: "gpt-5.6-luna", requests: 1, inputTokens: 100, outputTokens: 20, totalTokens: 120, cachedInputTokens: 0, requestIds: ["req_test"] };
const member = { organizationId: "org1", userId: "user1" };
let conversation: { id: string; title: string; clientId: string | null; client: { id: string; name: string } | null;
  messages: Array<{ role: string; content: string; metadata?: unknown; attachments?: unknown }> };
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("OPENAI_API_KEY", "fake-test-key"); vi.spyOn(console, "warn").mockImplementation(() => {});
  conversation = { id: "c1", title: "Nova conversa", clientId: null, client: null, messages: [] };
  mocks.clients.mockResolvedValue([]);mocks.reserve.mockResolvedValue(undefined);mocks.permissions.mockResolvedValue({NOTION:{canView:true},CLIENTS:{canView:true},OPERATIONS:{canView:true}});
  mocks.member.mockResolvedValue(member); mocks.db.assistantConversation.findFirst.mockImplementation(async () => conversation);
  mocks.client.mockResolvedValue({ id: "client1", name: "Cliente" });
  mocks.db.assistantMessage.create.mockImplementation(async ({ data }) => ({ id: data.role === "USER" ? "user-msg" : "assistant-msg", ...data }));
  mocks.db.$transaction.mockImplementation(async (callback) => callback(mocks.db));
  mocks.run.mockResolvedValue({ text: "Resposta", responseId: "current", toolEvents: [], usage, consultedClientIds: ["client1"] });
  mocks.inspect.mockImplementation(async (file: File) => ({ name: file.name, type: file.type, size: file.size }));
  mocks.upload.mockResolvedValue("file_test");
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
async function send(files: File[] = [], mode: string | null = "AI", message = "Pergunta atual") {
  const form = new FormData(); form.set("message", message);
  if (mode) form.set("mode", mode);
  files.forEach((file) => form.append("files", file));
  return POST(new Request("http://localhost/api/assistant/conversations/c1/messages", { method: "POST", body: form }), { params: Promise.resolve({ id: "c1" }) });
}

describe("contexto e diagnóstico persistidos da assistente", () => {
  it("usa somente histórico recente da conversa pertencente ao usuário e registra consumo", async () => {
    conversation.messages = [{ role: "ASSISTANT", content: "Resposta anterior" }, { role: "USER", content: "Pergunta anterior" }];
    const body = await (await send()).json();
    expect(mocks.db.assistantConversation.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "c1", organizationId: "org1", userId: "user1", status: "ACTIVE" },
      select: expect.objectContaining({ messages: expect.objectContaining({ take: 20 }) }),
    }));
    expect(mocks.run.mock.calls[0][0].history.map((message: { content: string }) => message.content)).toEqual(["Pergunta anterior", "Resposta anterior"]);
    expect(mocks.run.mock.calls[0][0].previousResponseId).toBeUndefined();
    expect(body.assistantMessage.metadata.openAiUsage).toEqual(usage);
    expect(body.assistantMessage.metadata.consultedClientIds).toEqual(["client1"]);
  });
  it("salva o código e request ID sem expor a mensagem bruta nem manter a cadeia antiga", async () => {
    const error = openAIRequestError(429, { code: "credit_balance_exhausted", message: "org-private secret-key" }, new Headers({ "x-request-id": "req_fail" }));
    error.usage = usage; mocks.run.mockRejectedValue(error);
    const body = await (await send()).json();
    expect(body.assistantMessage.content).toContain("saldo");
    expect(body.assistantMessage.metadata.openAiError).toMatchObject({ kind: "credits", code: "credit_balance_exhausted", requestId: "req_fail" });
    expect(body.assistantMessage.metadata.openAiUsage).toEqual(usage);
    expect(JSON.stringify(body)).not.toContain("org-private");
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("secret-key");
    expect(mocks.db.assistantConversation.update.mock.calls[0][0].data.lastOpenAiResponseId).toBeNull();
  });
  it("revalida clientes consultados anteriormente antes de enviar contexto à API", async () => {
    conversation.messages = [{ role: "ASSISTANT", content: "Dados privados", metadata: { consultedClientIds: ["old-client"] } }];
    mocks.client.mockResolvedValue(null);
    expect((await send()).status).toBe(403); expect(mocks.client).toHaveBeenCalledWith(member, "old-client");
    expect(mocks.run).not.toHaveBeenCalled(); expect(mocks.db.assistantMessage.create).not.toHaveBeenCalled();
  });
  it("revalida o cliente de uma prévia de aprendizado sem repassar snapshot interno", async () => {
    conversation.messages = [{ role: "ASSISTANT", content: "Prévia", metadata: { categoryLearningPreview: { client: { id: "preview-client" } } } }];
    mocks.client.mockResolvedValue(null);
    expect((await send()).status).toBe(403); expect(mocks.run).not.toHaveBeenCalled();
  });
  it("não reenvia uploads nem consulta a API depois de um bloqueio ao anexar arquivo", async () => {
    mocks.upload.mockRejectedValue(openAIRequestError(429, { code: "project_spend_limit_exceeded", message: "org-private" }, new Headers()));
    const body = await (await send([new File(["a"], "one.pdf", { type: "application/pdf" }), new File(["b"], "two.pdf", { type: "application/pdf" })])).json();
    expect(mocks.upload).toHaveBeenCalledTimes(1); expect(mocks.inspect).toHaveBeenCalledTimes(2);
    expect(mocks.run).not.toHaveBeenCalled(); expect(body.assistantMessage.metadata.openAiError.kind).toBe("spend_limit");
    expect(JSON.stringify(body)).not.toContain("org-private");
  });
  it("permanece funcional sem uma chave OpenAI e sem consumo da API", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const body = await (await send()).json();
    expect(body.assistantMessage.content).toContain("Posso consultar");
    expect(mocks.run).not.toHaveBeenCalled(); expect(body.assistantMessage.metadata.openAiUsage).toBeUndefined();
  });
  it("não lê histórico nem envia informações sem autenticação", async () => {
    mocks.member.mockResolvedValue(null);
    expect((await send()).status).toBe(401); expect(mocks.db.assistantConversation.findFirst).not.toHaveBeenCalled(); expect(mocks.run).not.toHaveBeenCalled();
  });
  it("o padrão não utiliza OpenAI nem envia anexos mesmo com chave configurada", async () => {
    const body = await (await send([new File(["a"], "one.pdf", { type: "application/pdf" })], null, "Leia esta fatura")).json();
    expect(body.assistantMessage.metadata.executionMode).toBe("INTERNAL");
    expect(body.assistantMessage.content).toContain("Nenhum lançamento financeiro foi enviado");
    expect(mocks.upload).not.toHaveBeenCalled(); expect(mocks.run).not.toHaveBeenCalled();
    expect(body.assistantMessage.metadata.openAiUsage).toBeUndefined();
  });
  it("faz consulta por ferramenta autorizada e salva relatório interno sem consumo", async () => {
    conversation.clientId = "client1"; conversation.client = { id: "client1", name: "Cliente" };
    mocks.execute.mockResolvedValue({ source: { queriedAt: "2026-09-17T12:00:00Z" }, payables: { count: 2, amount: 50 }, receivables: { count: 1, amount: 100 } });
    const body = await (await send([], "INTERNAL", "Relatório financeiro deste cliente em agosto de 2026")).json();
    expect(mocks.execute).toHaveBeenCalledWith({ member, conversationId: "c1" }, "audit_client_financials", JSON.stringify({ client_id: "client1", period_start: "2026-08-01", period_end: "2026-08-31" }));
    expect(body.assistantMessage.metadata.reportTitle).toContain("Relatório financeiro");
    expect(body.assistantMessage.metadata.consultedClientIds).toEqual(["client1"]);
    expect(body.assistantMessage.metadata.executionMode).toBe("INTERNAL"); expect(mocks.run).not.toHaveBeenCalled();
  });
  it("não cai automaticamente na IA quando não reconhece uma pergunta", async () => {
    const body = await (await send([], null, "Explique um assunto genérico fora do Hub")).json();
    expect(body.assistantMessage.metadata.executionMode).toBe("INTERNAL");
    expect(mocks.execute).not.toHaveBeenCalled(); expect(mocks.run).not.toHaveBeenCalled();
  });
  it("rejeita modo arbitrário", async () => {
    expect((await send([], "OTHER")).status).toBe(400);
    expect(mocks.run).not.toHaveBeenCalled(); expect(mocks.db.assistantMessage.create).not.toHaveBeenCalled();
  });
});

describe("modo automático econômico",()=>{
 it("responde pela base mesmo com OpenAI configurada",async()=>{
  const body=await (await send([],"AUTO","Como importar uma fatura?")).json();
  expect(body.assistantMessage.metadata.executionMode).toBe("INTERNAL");
  expect(mocks.run).not.toHaveBeenCalled();expect(mocks.reserve).not.toHaveBeenCalled();expect(mocks.upload).not.toHaveBeenCalled();
 });
 it("identifica cliente no texto sem seletor e mantém contexto para seguimento",async()=>{
  mocks.clients.mockResolvedValue([{id:"hb",name:"HB RODRIGUES LTDA"}]);
  mocks.execute.mockResolvedValue({metric:"BALANCE",accountBalances:[{name:"Banco",balance:500}],queriedAt:"2026-12-14",notice:"Saldo atual"});
  const body=await (await send([],"AUTO","Qual o saldo da HB Rodrigues?")).json();
  expect(body.resolvedClient.id).toBe("hb");expect(mocks.execute).toHaveBeenCalledWith(expect.anything(),"get_client_financial_position",expect.stringContaining('"client_id":"hb"'));
  expect(mocks.run).not.toHaveBeenCalled();
  expect(mocks.db.assistantConversation.update.mock.calls[0][0].data.clientId).toBe("hb");
 });
 it("cliente ambíguo não consulta o anterior nem chama IA",async()=>{
  conversation.clientId="old";conversation.client={id:"old",name:"Anterior"};
  mocks.clients.mockResolvedValue([{id:"p1",name:"PL SERVICOS - 22"},{id:"p2",name:"PL SERVICOS - 03"}]);
  const body=await (await send([],"AUTO","Qual saldo PL Servicos?")).json();
  expect(body.assistantMessage.content).toContain("mais de um cliente");
  expect(mocks.execute).not.toHaveBeenCalled();expect(mocks.run).not.toHaveBeenCalled();
 });
 it("não envia fatura reconhecida para OpenAI",async()=>{
  mocks.inspect.mockResolvedValue({name:"fatura.pdf",type:"application/pdf",size:1,readerIntent:{reader:"INVOICE",href:"/faturas",label:"Faturas"}});
  const body=await (await send([new File(["x"],"fatura.pdf")],"AUTO","Leia a fatura")).json();
  expect(body.assistantMessage.content).toContain("Faturas");
  expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.run).not.toHaveBeenCalled();
 });
 it("pergunta fora do catálogo pode usar IA e reserva cota antes da chamada",async()=>{
  await send([],"AUTO","Analise estes padrões novos não catalogados");
  expect(mocks.reserve).toHaveBeenCalledTimes(1);expect(mocks.run).toHaveBeenCalledTimes(1);
  expect(mocks.reserve.mock.invocationCallOrder[0]).toBeLessThan(mocks.run.mock.invocationCallOrder[0]);
 });
 it("cota esgotada não chama IA, e consulta interna continua funcionando",async()=>{
  mocks.reserve.mockRejectedValue(new Error("limite diário"));
  const body=await (await send([],"AUTO","Analise estes padrões novos não catalogados")).json();
  expect(body.assistantMessage.content).toContain("limite diário");expect(mocks.run).not.toHaveBeenCalled();
  await send([],"AUTO","Como importar uma fatura?");expect(mocks.run).not.toHaveBeenCalled();
 });
});

it("deixa a IA interpretar tarefas da colaboradora sem solicitar CNPJ dela",async()=>{
 const response=await(await send([],"AI","Quantas tarefas da Eduarda estão abertas hoje?")).json();
 expect(mocks.run).toHaveBeenCalledTimes(1);
 expect(response.assistantMessage.content).not.toContain("cliente");
});
it("e da colaboradora continua a consulta, sem usar o cliente anterior como pessoa",async()=>{
 conversation.clientId="client1";conversation.client={id:"client1",name:"Empresa Anterior"};
 conversation.messages=[{role:"ASSISTANT",content:"185 abertas.",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{area:"tasks",query:"tarefas abertas hoje",client_id:"",period_start:"2026-12-16",period_end:"2026-12-16",status:"PENDING"}}]}}];
 await send([],"AI","E da Eduarda?");
 expect(mocks.run).toHaveBeenCalledTimes(1);
 expect(mocks.run.mock.calls[0][0].prompt).toBe("E da Eduarda?");
});

it("voltar à visão geral limpa o cliente da conversa sem exigir nova conversa",async()=>{
 conversation.clientId="client1";conversation.client={id:"client1",name:"Cliente"};
 const body=await(await send([],"AI","Agora quero as atividades de todos os clientes")).json();
 expect(body.clientContextId).toBeNull();
 expect(mocks.run.mock.calls[0][0].client).toBeNull();
 expect(mocks.db.assistantConversation.update.mock.calls[0][0].data.clientId).toBeNull();
});
