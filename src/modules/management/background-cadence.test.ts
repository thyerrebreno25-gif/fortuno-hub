import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ claim: vi.fn(), finish: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: db.claim, managementSyncState: { updateMany: db.finish } } }));
import { runBackgroundMaintenance } from "./background-cadence";
beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-04T12:00:00Z")); db.claim.mockResolvedValue([{ id: "claimed" }]); db.finish.mockResolvedValue({ count: 1 }); });
it("skips support work when another instance owns the shared lease or cooldown", async () => {
  db.claim.mockResolvedValue([]); const work = vi.fn();
  expect(await runBackgroundMaintenance(work)).toEqual({ skipped: true });
  expect(work).not.toHaveBeenCalled(); expect(db.finish).not.toHaveBeenCalled();
});
it("waits five minutes between successful starts and protects a newer lease owner", async () => {
  const start = new Date(); await runBackgroundMaintenance(async () => { vi.advanceTimersByTime(90_000); }, start);
  expect(db.finish).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "cadence-support-maintenance-v1", lastStartedAt: start, leaseUntil: new Date(+start + 600_000) }, data: expect.objectContaining({ leaseUntil: new Date(+start + 300_000), lastError: null }) }));
});
it("allows failure retry on the next minute instead of waiting the full refresh interval", async () => {
  const start = new Date(); await expect(runBackgroundMaintenance(async () => { throw Error("failed"); }, start)).rejects.toThrow("failed");
  expect(db.finish.mock.calls[0][0].data.leaseUntil).toEqual(new Date(+start + 60_000));
});
it("does not run work if the database cannot claim a lease", async () => {
  db.claim.mockRejectedValueOnce(Error("offline")); const work = vi.fn();
  await expect(runBackgroundMaintenance(work)).rejects.toThrow("offline"); expect(work).not.toHaveBeenCalled();
});
