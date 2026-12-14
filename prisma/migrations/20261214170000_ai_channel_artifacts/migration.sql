CREATE TABLE IF NOT EXISTS "HubAIArtifact" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, fingerprint TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PROCESSING',
 result JSONB, "leaseUntil" TIMESTAMPTZ, "expiresAt" TIMESTAMPTZ NOT NULL,
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY ("organizationId",kind,fingerprint)
);
ALTER TABLE "HubAIArtifact" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "HubAIArtifact" FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS "HubAIArtifact_expiry" ON "HubAIArtifact"("expiresAt");

CREATE TABLE IF NOT EXISTS "AssistantHistoryTrash" (
 "conversationId" TEXT PRIMARY KEY REFERENCES "AssistantConversation"(id) ON DELETE CASCADE,
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "ownerId" TEXT NOT NULL, "deletedById" TEXT NOT NULL, "deletedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE "AssistantHistoryTrash" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "AssistantHistoryTrash" FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS "AssistantHistoryTrash_owner" ON "AssistantHistoryTrash"("organizationId","ownerId");
