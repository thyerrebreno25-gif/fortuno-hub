CREATE TABLE IF NOT EXISTS "HubAIProvider" (
 "organizationId" text NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK (provider IN ('OPENAI','GEMINI','ANTHROPIC')),
 enabled boolean NOT NULL DEFAULT false,
 model text NOT NULL DEFAULT 'gpt-6-luna',
 "dailyRequestLimit" integer NOT NULL DEFAULT 50 CHECK ("dailyRequestLimit" BETWEEN 1 AND 100000),
 "fallbackToInternal" boolean NOT NULL DEFAULT true,
 "automaticSwitch" boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1,
 "updatedById" text REFERENCES "User"(id) ON DELETE SET NULL,
 "updatedAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY ("organizationId",provider)
);
CREATE TABLE IF NOT EXISTS "HubAIRequest" (
 id text PRIMARY KEY,
 "organizationId" text NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "userId" text REFERENCES "User"(id) ON DELETE SET NULL,
 provider text NOT NULL,
 feature text NOT NULL,
 model text,
 endpoint text NOT NULL,
 state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','SUCCESS','FAILED','NETWORK_ERROR')),
 "httpStatus" integer,
 "requestId" text,
 "startedAt" timestamptz NOT NULL DEFAULT now(),
 "finishedAt" timestamptz,
 "durationMs" integer,
 "inputTokens" bigint,
 "outputTokens" bigint,
 "cachedInputTokens" bigint,
 "audioSeconds" numeric,
 limits jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS "HubAIRequest_org_started_idx" ON "HubAIRequest" ("organizationId","startedAt" DESC);
CREATE INDEX IF NOT EXISTS "HubAIRequest_org_provider_feature_idx" ON "HubAIRequest" ("organizationId",provider,feature,"startedAt" DESC);
ALTER TABLE "HubAIProvider" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HubAIRequest" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "HubAIProvider","HubAIRequest" FROM anon,authenticated;
INSERT INTO "HubAIProvider" ("organizationId",provider,enabled,model)
 SELECT id,'OPENAI',true,'gpt-6-luna' FROM "Organization"
 ON CONFLICT ("organizationId",provider) DO NOTHING;
