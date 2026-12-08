CREATE TABLE IF NOT EXISTS "HubObligationTemplate" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, data JSONB NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("organizationId","clientId",kind)
);
CREATE TABLE IF NOT EXISTS "HubObligation" (
 id TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE CASCADE,
 month TEXT NOT NULL CHECK(month ~ '^\d{4}-(0[1-9]|1[0-2])$'), kind TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','RECEIVED','COMPLETED','REVIEW','DISREGARDED')),
 "dueDate" TEXT, "responsibleId" TEXT REFERENCES "User"(id) ON DELETE SET NULL,
 documents JSONB NOT NULL DEFAULT '[]', reason TEXT NOT NULL DEFAULT '',
 "requestedBy" TEXT, "decidedBy" TEXT, "noticeId" TEXT,
 revision INTEGER NOT NULL DEFAULT 1, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("organizationId","clientId",month,kind)
);
CREATE INDEX IF NOT EXISTS "HubObligation_pending" ON "HubObligation"("organizationId",month,status,"dueDate");
CREATE INDEX IF NOT EXISTS "OperationActivity_effort_reference" ON "OperationActivity"("organizationId","responsibleId","completedAt") WHERE "deletedAt" IS NULL AND status='COMPLETED';
CREATE TABLE IF NOT EXISTS "HubLoginCampaign" (
 id TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 title TEXT NOT NULL, subtitle TEXT NOT NULL, label TEXT NOT NULL, color TEXT NOT NULL,
 "startsAt" TIMESTAMP(3) NOT NULL, "endsAt" TIMESTAMP(3) NOT NULL,
 published BOOLEAN NOT NULL DEFAULT false, revision INTEGER NOT NULL DEFAULT 1,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "HubLoginCampaign_schedule" ON "HubLoginCampaign"(published,"startsAt","endsAt");
ALTER TABLE "HubObligationTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HubObligation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HubLoginCampaign" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "HubObligationTemplate","HubObligation","HubLoginCampaign" FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "HubObligationTemplate","HubObligation","HubLoginCampaign" FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "HubObligationTemplate","HubObligation","HubLoginCampaign" FROM authenticated; END IF;
END $$;
