CREATE TABLE IF NOT EXISTS "AuditBatch" (
 id TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "createdById" TEXT NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
 "reviewerId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
 team TEXT, "ownerId" TEXT, "periodStart" TEXT NOT NULL, "periodEnd" TEXT NOT NULL,
 "historyMonths" INTEGER NOT NULL DEFAULT 3 CHECK ("historyMonths" BETWEEN 3 AND 12),
 "testMode" BOOLEAN NOT NULL DEFAULT FALSE, status TEXT NOT NULL DEFAULT 'QUEUED',
 "requestKey" TEXT NOT NULL, "leaseId" TEXT, "leaseUntil" TIMESTAMPTZ,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 "sentAt" TIMESTAMPTZ, "lastError" TEXT,
 UNIQUE ("organizationId", "createdById", "requestKey")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AuditBatch_one_running_org" ON "AuditBatch"("organizationId") WHERE status IN ('QUEUED','RUNNING');
CREATE INDEX IF NOT EXISTS "AuditBatch_owner" ON "AuditBatch"("organizationId","reviewerId","createdAt");
CREATE TABLE IF NOT EXISTS "AuditBatchItem" (
 id TEXT PRIMARY KEY, "batchId" TEXT NOT NULL REFERENCES "AuditBatch"(id) ON DELETE CASCADE,
 "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE CASCADE,
 "auditId" TEXT UNIQUE REFERENCES "Audit"(id) ON DELETE SET NULL,
 status TEXT NOT NULL DEFAULT 'QUEUED', phase TEXT NOT NULL DEFAULT 'READ',
 attempts INTEGER NOT NULL DEFAULT 0, "nextAttemptAt" TIMESTAMPTZ,
 "lastError" TEXT, reading JSONB, reviews JSONB NOT NULL DEFAULT '[]'::jsonb,
 "recordCount" INTEGER NOT NULL DEFAULT 0, "segmentCount" INTEGER NOT NULL DEFAULT 0, "segmentsDone" INTEGER NOT NULL DEFAULT 0,
 decisions JSONB NOT NULL DEFAULT '[]'::jsonb, "reviewedById" TEXT REFERENCES "User"(id),
 "reviewedAt" TIMESTAMPTZ, "reviewNote" TEXT, revision INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE ("batchId","clientId")
);
CREATE INDEX IF NOT EXISTS "AuditBatchItem_work" ON "AuditBatchItem"("batchId",status,"createdAt");
ALTER TABLE "AuditBatch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditBatchItem" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "AuditBatch", "AuditBatchItem" FROM anon, authenticated, PUBLIC;
CREATE TABLE IF NOT EXISTS "AuditResetState" (
 "organizationId" TEXT PRIMARY KEY REFERENCES "Organization"(id) ON DELETE CASCADE,
 generation INTEGER NOT NULL DEFAULT 0, "resetAt" TIMESTAMPTZ, "resetById" TEXT
);
ALTER TABLE "AuditResetState" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "AuditResetState" FROM anon, authenticated, PUBLIC;
