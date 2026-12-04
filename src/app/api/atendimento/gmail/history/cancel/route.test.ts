import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ member: vi.fn(), permission: vi.fn(), update: vi.fn(), connection: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { emailConnection: { updateMany: m.update, findFirst: m.connection } } }));
vi.mock("@/modules/atendimento/auth", () => ({ getServiceCenterMember: m.member, getServiceCenterPermission: m.permission }));
import { POST } from "./route";
beforeEach(() => { vi.clearAllMocks(); m.member.mockResolvedValue({ active: true, organizationId: "own-org", role: "MASTER" }); m.permission.mockResolvedValue({ canView: true, canManage: true }); m.update.mockResolvedValue({ count: 1 }); m.connection.mockResolvedValue({ id: "shown-mailbox" }); });
it("rejects unauthenticated and inactive sessions", async () => {
  m.member.mockResolvedValueOnce(null).mockResolvedValueOnce({ active: false });
  expect((await POST()).status).toBe(401); expect((await POST()).status).toBe(401); expect(m.update).not.toHaveBeenCalled();
});
it("requires management permission", async () => {
  m.permission.mockResolvedValueOnce({ canView: true, canManage: false });
  expect((await POST()).status).toBe(403); expect(m.update).not.toHaveBeenCalled();
});
it("cancels only connected Gmail histories of this organization without disconnecting or resetting cursors", async () => {
  const response = await POST(); expect(response.status).toBe(200);
  expect(m.update).toHaveBeenCalledExactlyOnceWith({ where: { id: "shown-mailbox", organizationId: "own-org", provider: "GMAIL", active: true, historyImportCancelledAt: null }, data: { historyImportCancelledAt: expect.any(Date) } });
  expect(await response.json()).toMatchObject({ cancelled: true, connections: 1 });
});
it("is idempotent when the import was already cancelled", async () => {
  m.update.mockResolvedValueOnce({ count: 0 }); expect((await POST()).status).toBe(200);
});

it("does not claim cancellation when persistence fails", async () => { m.update.mockRejectedValueOnce(new Error("offline")); const response = await POST(); expect(response.status).toBe(503); expect(await response.json()).not.toHaveProperty("cancelled"); });

it("does not touch other mailboxes when no current account is connected", async () => { m.connection.mockResolvedValueOnce(null); expect((await POST()).status).toBe(404); expect(m.update).not.toHaveBeenCalled(); });
