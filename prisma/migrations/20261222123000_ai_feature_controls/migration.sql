DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='HubAIProvider' AND column_name='disabledFeatures') THEN
  ALTER TABLE "HubAIProvider" ADD COLUMN "disabledFeatures" JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof("disabledFeatures")='array');
  UPDATE "HubAIProvider" SET "paidFallbackEnabled"=false,"dailyPaidTextLimitUSD"=0.25,revision=revision+1,"updatedAt"=NOW() WHERE provider='OPENAI';
 END IF;
END $$;
ALTER TABLE "HubAIProvider" ALTER COLUMN "dailyPaidTextLimitUSD" SET DEFAULT 0.25;
