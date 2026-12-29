CREATE TABLE IF NOT EXISTS "ContaAzulMcpPolicy" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE CASCADE,
 enabled BOOLEAN NOT NULL DEFAULT TRUE,
 "dailyLimit" INTEGER CHECK ("dailyLimit" IS NULL OR "dailyLimit">0),
 "planName" TEXT,
 "billingStatus" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("billingStatus" IN ('UNKNOWN','INCLUDED','CUSTOM')),
 "billingNote" TEXT,
 "lastCheckedAt" TIMESTAMPTZ,
 "checkState" TEXT CHECK ("checkState" IN ('CONNECTED','FAILED')),
 "checkedIdentity" TEXT,
 "toolCount" INTEGER,
 revision INTEGER NOT NULL DEFAULT 0,
 "updatedById" TEXT,
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY ("organizationId","clientId")
);
CREATE TABLE IF NOT EXISTS "ContaAzulCallLog" (
 id TEXT PRIMARY KEY,
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE CASCADE,
 "tenantKey" TEXT NOT NULL,
 transport TEXT NOT NULL CHECK (transport IN ('MCP','API')),
 operation TEXT NOT NULL,
 feature TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','SUCCESS','HTTP_ERROR','NETWORK_ERROR','TOOL_ERROR')),
 "httpStatus" INTEGER,
 "startedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 "finishedAt" TIMESTAMPTZ,
 "durationMs" INTEGER,
 limits JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS "ContaAzulCallLog_org_date" ON "ContaAzulCallLog" ("organizationId","startedAt" DESC);
CREATE INDEX IF NOT EXISTS "ContaAzulCallLog_client_date" ON "ContaAzulCallLog" ("organizationId","clientId",transport,"startedAt" DESC);
CREATE INDEX IF NOT EXISTS "ContaAzulCallLog_tenant_date" ON "ContaAzulCallLog" ("organizationId","tenantKey","startedAt" DESC);
ALTER TABLE "ContaAzulMcpPolicy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContaAzulCallLog" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ContaAzulMcpPolicy","ContaAzulCallLog" FROM anon,authenticated;
