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
