CREATE TABLE IF NOT EXISTS "EmailSpamRule" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "ruleKey" TEXT NOT NULL,
 "senderEmail" TEXT,
 "relayEmail" TEXT,
 "relayName" TEXT,
 "createdById" TEXT NOT NULL,
 active BOOLEAN NOT NULL DEFAULT true,
 "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
 PRIMARY KEY ("organizationId","ruleKey")
);
CREATE INDEX IF NOT EXISTS "EmailSpamRule_sender_idx" ON "EmailSpamRule" ("organizationId","senderEmail");
ALTER TABLE "EmailSpamRule" ENABLE ROW LEVEL SECURITY;
