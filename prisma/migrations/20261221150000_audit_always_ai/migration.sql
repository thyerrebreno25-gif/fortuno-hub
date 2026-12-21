ALTER TABLE "AuditBatch" ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'PORTFOLIO';
ALTER TABLE "AuditBatchItem" ADD COLUMN IF NOT EXISTS programming JSONB;
-- Allow a durable queue, while only one batch per organization runs at a time.
DROP INDEX IF EXISTS "AuditBatch_one_running_org";
CREATE UNIQUE INDEX IF NOT EXISTS "AuditBatch_one_running_org" ON "AuditBatch" ("organizationId") WHERE status='RUNNING';
CREATE INDEX IF NOT EXISTS "AuditBatch_preparation" ON "AuditBatch" ("organizationId",mode,"createdAt" DESC);

ALTER TABLE "AuditResetState" ADD COLUMN IF NOT EXISTS "preparingUntil" TIMESTAMPTZ;
