import { prisma } from "@/lib/prisma";

// Stored in the shared database: serverless instances and overlapping deployments
// must agree on both the execution lease and the next eligible refresh.
export async function runBackgroundMaintenance(work: () => Promise<void>, now = new Date()) {
  const id = "cadence-support-maintenance-v1";
  const leaseUntil = new Date(+now + 10 * 60_000);
  const claimed = await prisma.$queryRaw<Array<{ id: string }>>`
    INSERT INTO "ManagementSyncState" (id, origin, "lastStartedAt", "leaseUntil")
    VALUES (${id}, 'support-maintenance', ${now}, ${leaseUntil})
    ON CONFLICT (id) DO UPDATE
      SET "lastStartedAt" = EXCLUDED."lastStartedAt", "leaseUntil" = EXCLUDED."leaseUntil"
      WHERE "ManagementSyncState"."leaseUntil" IS NULL
         OR "ManagementSyncState"."leaseUntil" <= ${now}
    RETURNING id
  `;
  if (!claimed.length) return { skipped: true };
  let failed = false;
  try {
    await work();
    return { skipped: false };
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    const finishedAt = new Date();
    // Compare the lease owner too, so an expired invocation cannot release a
    // newer execution's lease. Failed work can retry on the next minute tick.
    await prisma.managementSyncState.updateMany({
      where: { id, lastStartedAt: now, leaseUntil },
      data: {
        lastFinishedAt: finishedAt,
        leaseUntil: new Date(Math.max(+finishedAt, +now + (failed ? 60_000 : 5 * 60_000))),
        lastError: failed ? "Sincronização de apoio incompleta; nova tentativa no próximo ciclo." : null,
      },
    });
  }
}
