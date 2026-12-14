ALTER TABLE "HubAIProvider"
 ADD COLUMN IF NOT EXISTS "complimentaryEnabled" boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS "paidFallbackEnabled" boolean NOT NULL DEFAULT true,
 ADD COLUMN IF NOT EXISTS "dailyPaidTextLimitUSD" numeric(12,6) NOT NULL DEFAULT 0.25 CHECK ("dailyPaidTextLimitUSD" BETWEEN 0 AND 100),
 ADD COLUMN IF NOT EXISTS "offerConfirmedAt" timestamptz;
ALTER TABLE "HubAIRequest"
 ADD COLUMN IF NOT EXISTS "billingRoute" text NOT NULL DEFAULT 'UNCLASSIFIED',
 ADD COLUMN IF NOT EXISTS "complimentaryGroup" text,
 ADD COLUMN IF NOT EXISTS "reservedTokens" integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "reservedUSD" numeric(16,8) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS "standardCostUSD" numeric(16,8),
 ADD COLUMN IF NOT EXISTS "contextTokens" integer,
 ADD COLUMN IF NOT EXISTS "responseId" text;
CREATE INDEX IF NOT EXISTS "HubAIRequest_org_response_idx" ON "HubAIRequest" ("organizationId","responseId") WHERE "responseId" IS NOT NULL;
