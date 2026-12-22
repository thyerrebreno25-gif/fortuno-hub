CREATE TABLE IF NOT EXISTS "ContaAzulRequestThrottle" (
 "tenantKey" text PRIMARY KEY,
 "nextAllowedAt" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE "ContaAzulRequestThrottle" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ContaAzulRequestThrottle" FROM anon,authenticated;
