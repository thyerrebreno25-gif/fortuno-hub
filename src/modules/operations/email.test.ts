vi.mock("./completion-documents",()=>({completionDocumentDownloads:vi.fn(async()=>[{name:"Relatório.pdf",url:"https://storage.example.test/storage/v1/object/sign/operation-attachments/org/activity/file.pdf?token=file-only"}])}));
import { afterEach, expect, it, vi } from "vitest";
import { sendOperationCompletionEmail } from "./email";
const input = { to: [" CONTATO@HOLDERCONTABILIDADE.COM "], activityId: "unit", title: "Tarefa", clientName: "Cliente", responsibleName: "Pessoa", completedAt: new Date(), totalSeconds: 0, checklistDone: 0, checklistTotal: 0, files: [] };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("never contacts the provider if all completion recipients are blocked", async () => {
  vi.stubEnv("RESEND_API_KEY", "unit"); const send = vi.fn(); vi.stubGlobal("fetch", send);
  expect((await sendOperationCompletionEmail(input)).sent).toBe(false); expect(send).not.toHaveBeenCalled();
});
it("removes the blocked address but preserves other completion recipients", async () => {
  vi.stubEnv("RESEND_API_KEY", "unit"); const send = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "unit" }) }); vi.stubGlobal("fetch", send);
  await sendOperationCompletionEmail({ ...input, to: [...input.to, "allowed@example.com"] });
  expect(JSON.parse(send.mock.calls[0][1].body).to).toEqual(["allowed@example.com"]);
});

it("envia somente downloads de arquivos, nunca o caminho interno de atividades",async()=>{
 vi.stubEnv("RESEND_API_KEY","unit");vi.stubEnv("NEXT_PUBLIC_APP_URL","https://hub.example.test");
 const send=vi.fn().mockResolvedValue({ok:true,json:async()=>({id:"unit"})});vi.stubGlobal("fetch",send);
 await sendOperationCompletionEmail({...input,to:["allowed@example.test"],organizationId:"org",files:["Relatório.pdf"],documents:[{name:"Relatório.pdf",storagePath:"org/unit/file.pdf"}]});
 const body=JSON.parse(send.mock.calls[0][1].body);
 expect(body.html).toContain("Baixar arquivo");
 expect(body.text).toContain("token=file-only");
 expect(body.html).not.toContain("/operacoes");expect(body.text).not.toContain("/operacoes");
 expect(body.html).not.toContain("https://hub.example.test");
});
it("mesmo sem documentos nunca oferece o painel como botão de download",async()=>{
 vi.stubEnv("RESEND_API_KEY","unit");vi.stubEnv("NEXT_PUBLIC_APP_URL","https://hub.example.test");
 const send=vi.fn().mockResolvedValue({ok:true,json:async()=>({id:"unit"})});vi.stubGlobal("fetch",send);
 await sendOperationCompletionEmail({...input,to:["allowed@example.test"]});
 const body=JSON.parse(send.mock.calls[0][1].body);
 expect(body.html).not.toContain("/operacoes");expect(body.html).not.toContain("Baixar documentos da tarefa");
});
