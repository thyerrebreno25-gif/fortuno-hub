CREATE TABLE IF NOT EXISTS "EmailComposeDraft" (
 id TEXT PRIMARY KEY,
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
 "connectionId" TEXT NOT NULL REFERENCES "EmailConnection"(id) ON DELETE RESTRICT,
 status TEXT NOT NULL DEFAULT 'DRAFT',
 attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
 payload JSONB, "payloadHash" TEXT,
 "providerMessageId" TEXT, "providerThreadId" TEXT, "ticketId" TEXT,
 "lastError" TEXT, "sendStartedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "EmailComposeDraft_owner_idx" ON "EmailComposeDraft"("organizationId","userId","createdAt");
ALTER TABLE "EmailComposeDraft" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "EmailComposeDraft" FROM anon,authenticated;
