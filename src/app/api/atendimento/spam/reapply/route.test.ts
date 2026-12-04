import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ member: vi.fn(), permission: vi.fn(), find: vi.fn(), learn: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { serviceTicket: { findMany: m.find } } }));
vi.mock("@/modules/atendimento/auth", () => ({ getServiceCenterMember: m.member, getServiceCenterPermission: m.permission, SERVICE_CENTER_MANAGER_ROLES: new Set(["MASTER"]) }));
vi.mock("@/modules/atendimento/spam", () => ({ learnEmailSpam: m.learn }));
import { POST } from "./route";
beforeEach(() => { vi.resetAllMocks(); m.member.mockResolvedValue({ active: true, userId: "manager", organizationId: "org", role: "MASTER" }); m.permission.mockResolvedValue({ canView: true, canEdit: true }); m.find.mockResolvedValue([]); });
it("does not let operators propagate rules for the organization", async () => { m.member.mockResolvedValue({ active: true, organizationId: "org", role: "OPERATOR" }); expect((await POST()).status).toBe(403); expect(m.find).not.toHaveBeenCalled(); });
it("learns only spam explicitly marked by users in the current email organization", async () => { m.find.mockResolvedValue([{ id: "t", senderEmail: "m@merchant.test", senderName: "Loja" }]); m.learn.mockResolvedValue({ learned: true, changed: 5 }); const response = await POST(); expect(response.status).toBe(200); expect(m.find.mock.calls[0][0].where).toMatchObject({ organizationId: "org", source: { in: ["GMAIL", "MANUAL"] }, status: "SPAM", history: { some: { userId: { not: null }, type: "STATUS_CHANGED", metadata: { path: ["status"], equals: "SPAM" } } } }); expect(await response.json()).toMatchObject({ rules: 1, changed: 5 }); });
