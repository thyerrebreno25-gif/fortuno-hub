import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ member: vi.fn(), permission: vi.fn(), poll: vi.fn(), after: vi.fn() }));
vi.mock("next/server", async (original) => ({ ...await original<typeof import("next/server")>(), after: m.after }));
vi.mock("@/modules/atendimento/auth", () => ({ getServiceCenterMember: m.member, getServiceCenterPermission: m.permission }));
vi.mock("@/modules/atendimento/gmail/sync", () => ({ pollGmailConnections: m.poll }));
import { POST } from "./route";
beforeEach(() => { vi.clearAllMocks(); m.member.mockResolvedValue({ organizationId: "own-org", role: "OPERATOR" }); m.permission.mockResolvedValue({ canView: true }); });
it("requires authentication before starting any import", async () => {
  m.member.mockResolvedValueOnce(null);
  expect((await POST(new Request("https://hub.test/api/atendimento/gmail/sync", { method: "POST" }))).status).toBe(401); expect(m.after).not.toHaveBeenCalled();
});
it("checks service-center permission", async () => {
  m.permission.mockResolvedValueOnce({ canView: false });
  expect((await POST(new Request("https://hub.test/api/atendimento/gmail/sync", { method: "POST" }))).status).toBe(403); expect(m.after).not.toHaveBeenCalled();
});
it("runs only for the authenticated organization, after the response", async () => {
  expect((await POST(new Request("https://hub.test/api/atendimento/gmail/sync", { method: "POST" }))).status).toBe(202); expect(m.poll).not.toHaveBeenCalled();
  await m.after.mock.calls[0][0](); expect(m.poll).toHaveBeenCalledExactlyOnceWith("own-org", false);
});


it("manual sync waits for current messages and bypasses the cooldown for authenticated operators",async()=>{m.poll.mockResolvedValue({processed:3,failed:0,alreadyRunning:0,connections:1});const response=await POST(new Request("https://hub.test/api/atendimento/gmail/sync?force=1",{method:"POST"}));expect(response.status).toBe(200);expect(m.poll).toHaveBeenCalledWith("own-org",true,{currentOnly:true});expect(m.after).not.toHaveBeenCalled();expect(await response.json()).toMatchObject({completed:true,processed:3});});
it("refresh can await current mail while preserving the automatic cooldown",async()=>{m.poll.mockResolvedValue({processed:0,failed:0,alreadyRunning:0,connections:1});expect((await POST(new Request("https://hub.test/api/atendimento/gmail/sync?wait=1",{method:"POST"}))).status).toBe(200);expect(m.poll).toHaveBeenCalledWith("own-org",false,{currentOnly:true});});
it("does not report success when Gmail fails",async()=>{m.poll.mockResolvedValue({processed:0,failed:1,alreadyRunning:0,connections:1});expect((await POST(new Request("https://hub.test/api/atendimento/gmail/sync?force=1",{method:"POST"}))).status).toBe(503);});
