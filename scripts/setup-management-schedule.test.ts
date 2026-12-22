import { afterEach, beforeEach, expect, it, vi } from "vitest";
// @ts-expect-error The deployment bootstrap is native ESM JavaScript.
import { setupManagementSchedule } from "./setup-management-schedule.mjs";
const query = vi.fn();
beforeEach(() => { query.mockReset().mockResolvedValue({ rows: [] }); vi.stubEnv("VERCEL_ENV", "production"); vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "fortuno-hub-7fvh.vercel.app"); vi.stubEnv("CRON_SECRET", "unit-test-only"); });
afterEach(() => vi.unstubAllEnvs());
it("does not install a scheduler from the retired project or previews", async () => {
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "fortuno-hub.vercel.app"); await setupManagementSchedule({ query });
  vi.stubEnv("VERCEL_ENV", "preview"); await setupManagementSchedule({ query }); expect(query).not.toHaveBeenCalled();
});
it("consolidates only the audited HTTP schedules and retains the 20h SQL closure", async () => {
  await setupManagementSchedule({ query });
  const calls = query.mock.calls;
  expect(calls.find(([sql]) => sql.includes("cron.unschedule"))?.[1][0]).toHaveLength(2);
  expect(calls.some(([sql, args]) => sql.includes("vault.create_secret") && args[0] === "https://app.hubsuporte.shop/api/cron/management")).toBe(true);
  expect(calls.some(([sql]) => sql.includes("fortuno-ad-hoc-close"))).toBe(true);
  expect(calls.at(-1)?.[0]).toBe("COMMIT");
});
it("rolls back removal of old jobs if the canonical schedule cannot be configured", async () => {
  query.mockImplementation(async (sql: string) => { if (sql.includes("vault.create_secret")) throw Object.assign(Error("failure"), { code: "UNIT_FAILURE" }); return { rows: [] }; });
  await expect(setupManagementSchedule({ query })).rejects.toThrow("failure");
  expect(query.mock.calls.some(([sql]) => sql === "ROLLBACK")).toBe(true);
  expect(query.mock.calls.some(([sql]) => sql === "COMMIT")).toBe(false);
});

it("installs one independent five-minute health job using Vault without exposing its token",async()=>{
 await setupManagementSchedule({query});
 const scheduled=query.mock.calls.find(([sql,args])=>sql.includes("*/5 * * * *")&&args[0].startsWith("fortuno-integration-health-"));
 expect(scheduled).toBeDefined();expect(scheduled?.[1][1]).toContain("vault.decrypted_secrets");expect(scheduled?.[1][1]).not.toContain("unit-test-only");
 expect(query.mock.calls.some(([sql,args])=>sql.includes("vault.create_secret")&&args[0]==="https://app.hubsuporte.shop/api/cron/integration-health")).toBe(true);
});

it("runs audits in an independent window only while a durable queue needs work",async()=>{await setupManagementSchedule({query});const call=query.mock.calls.find(([sql,args])=>sql.includes("cron.schedule($1")&&args[0].startsWith("fortuno-audit-"));expect(call).toBeDefined();expect(call?.[1][1]).toContain('WHERE EXISTS(SELECT 1 FROM "public"."AuditBatch"');expect(call?.[1][1]).toContain("PAUSED_BUDGET");expect(call?.[1][1]).toContain("nextAttemptAt");expect(call?.[1][1]).not.toContain("unit-test-only");});
