import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ member: vi.fn(), permission: vi.fn(), connection: vi.fn(), state: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { emailConnection: { findFirst: m.connection }, managementSyncState: { findUnique: m.state } } }));
vi.mock("@/modules/atendimento/auth", () => ({ getServiceCenterMember: m.member, getServiceCenterPermission: m.permission }));
import { GET } from "./route";
beforeEach(() => { vi.clearAllMocks(); m.member.mockResolvedValue({ organizationId: "org", role: "MASTER" }); m.permission.mockResolvedValue({ canView: true, canManage: true }); m.state.mockResolvedValue(null); });
it("requires authentication and view permission", async () => { m.member.mockResolvedValueOnce(null); expect((await GET()).status).toBe(401); m.permission.mockResolvedValueOnce({ canView: false }); expect((await GET()).status).toBe(403); expect(m.connection).not.toHaveBeenCalled(); });
it("reports cancellation even when an older worker left historical metadata in progress", async () => {
  m.connection.mockResolvedValueOnce({ id: "box", metadata: { inboxBackfillComplete: false, inboxBackfillHistoryId: "10" }, historyImportCancelledAt: new Date(), watchExpiresAt: null });
  const response = await GET(); expect(await response.json()).toMatchObject({ historyCancelled: true, recovering: false, connected: true });
  expect(m.connection.mock.calls[0][0].where).toEqual({ organizationId: "org", provider: "GMAIL", active: true });
});
it.each([true, false])("reports whether historical recovery is actually pending (complete=%s)", async complete => {
  m.connection.mockResolvedValueOnce({ id: "box", metadata: { inboxBackfillComplete: complete }, historyImportCancelledAt: null, watchExpiresAt: null });
  const body = await (await GET()).json(); expect(body.recovering).toBe(!complete); expect(body.historyCancelled).toBe(false); expect(body.connection).not.toHaveProperty("metadata");
});
