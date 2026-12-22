ALTER TABLE "HubAIProvider" ALTER COLUMN "paidFallbackEnabled" SET DEFAULT false;
ALTER TABLE "HubAIProvider" ALTER COLUMN "dailyPaidTextLimitUSD" SET DEFAULT 0;
UPDATE "HubAIProvider" SET "paidFallbackEnabled"=false,"dailyPaidTextLimitUSD"=0,revision=revision+1,"updatedAt"=NOW() WHERE provider='OPENAI' AND ("paidFallbackEnabled" OR "dailyPaidTextLimitUSD"<>0);
CREATE INDEX IF NOT EXISTS "HubAIRequest_provider_started" ON "HubAIRequest" (provider,"startedAt" DESC);
