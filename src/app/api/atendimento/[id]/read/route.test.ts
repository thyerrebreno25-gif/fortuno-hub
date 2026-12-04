import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ member: vi.fn(), permission: vi.fn(), find: vi.fn(), save: vi.fn(), clear: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { serviceTicket: { findFirst: m.find } } }));
vi.mock("@/modules/atendimento/auth", () => ({ getServiceCenterMember: m.member, getServiceCenterPermission: m.permission }));
vi.mock("@/modules/atendimento/read-state", () => ({ saveEmailReadState: m.save, clearEmailReadState: m.clear }));
import { POST, DELETE } from "./route";
const context = { params: Promise.resolve({ id: "ticket" }) };
const request = (messageId: unknown) => new Request("https://hub.test/read", { method: "POST", body: JSON.stringify({ messageId }) });
beforeEach(() => { vi.resetAllMocks(); m.member.mockResolvedValue({ active: true, organizationId: "org", userId: "operator", role: "OPERATOR" }); m.permission.mockResolvedValue({ canView: true, canEdit: false }); m.find.mockResolvedValue(null); m.save.mockResolvedValue(undefined); });
it("denies unauthenticated and inactive users", async () => { m.member.mockResolvedValueOnce(null); expect((await POST(request("m"), context)).status).toBe(401); m.member.mockResolvedValueOnce({ active: false }); expect((await POST(request("m"), context)).status).toBe(401); expect(m.find).not.toHaveBeenCalled(); });
it("requires email viewing permission", async () => { m.permission.mockResolvedValue({ canView: false }); expect((await POST(request("m"), context)).status).toBe(403); expect(m.save).not.toHaveBeenCalled(); });
it("rejects missing message ids and does not mark unseen newer messages", async () => { expect((await POST(request(null), context)).status).toBe(400); expect((await POST(request("newer-not-rendered"), context)).status).toBe(404); expect(m.find.mock.calls[0][0]).toMatchObject({ where: { id: "ticket", organizationId: "org", source: { in: ["GMAIL", "MANUAL"] } }, select: { messages: { where: { id: "newer-not-rendered", direction: "INBOUND" } } } }); expect(m.save).not.toHaveBeenCalled(); });
it("records reading for this user only, without edit rights or email status changes", async () => { const cursor = { id: "m", createdAt: new Date("2026-12-04T12:00:00Z") }; m.find.mockResolvedValue({ id: "ticket", messages: [cursor] }); const res = await POST(request("m"), context); expect(res.status).toBe(200); expect(m.save).toHaveBeenCalledWith("org", "operator", "ticket", cursor); expect(await res.json()).toMatchObject({ ok: true, cursor: { id: "m" } }); });
it("reports persistence failures without falsely confirming reading", async () => { m.find.mockResolvedValue({ id: "ticket", messages: [{ id: "m", createdAt: new Date() }] }); m.save.mockRejectedValue(Error("database secret")); const res = await POST(request("m"), context); expect(res.status).toBe(503); expect(JSON.stringify(await res.json())).not.toContain("secret"); });

const unreadRequest = () => new Request("https://hub.test/read", { method: "DELETE" });
it("requires an active session to mark unread", async () => {
  m.member.mockResolvedValueOnce(null).mockResolvedValueOnce({ active: false });
  expect((await DELETE(unreadRequest(), context)).status).toBe(401);
  expect((await DELETE(unreadRequest(), context)).status).toBe(401);
  expect(m.clear).not.toHaveBeenCalled();
});
it("requires permission to view e-mails before marking unread", async () => {
  m.permission.mockResolvedValueOnce({ canView: false });
  expect((await DELETE(unreadRequest(), context)).status).toBe(403);
  expect(m.clear).not.toHaveBeenCalled();
});
it("does not mark messages outside this organization or outside the email channel", async () => {
  expect((await DELETE(unreadRequest(), context)).status).toBe(404);
  expect(m.find).toHaveBeenCalledWith({ where: { id: "ticket", organizationId: "org", source: { in: ["GMAIL", "MANUAL"] } }, select: { id: true } });
  expect(m.clear).not.toHaveBeenCalled();
});
it("can mark unread for this viewer without editing the ticket or other viewers", async () => {
  m.find.mockResolvedValueOnce({ id: "ticket" });
  const response = await DELETE(unreadRequest(), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, isUnread: true });
  expect(m.clear).toHaveBeenCalledExactlyOnceWith("org", "operator", "ticket");
  expect(m.save).not.toHaveBeenCalled();
});
it("does not confirm unread if persistence failed", async () => {
  m.find.mockResolvedValueOnce({ id: "ticket" }); m.clear.mockRejectedValueOnce(new Error("private database detail"));
  const response = await DELETE(unreadRequest(), context);
  expect(response.status).toBe(503); expect(JSON.stringify(await response.json())).not.toContain("private");
});
