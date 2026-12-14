ALTER TABLE "HubAIProvider"
 ADD COLUMN IF NOT EXISTS "complimentaryModel" text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS "modelAvailability" jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD COLUMN IF NOT EXISTS "modelsCheckedAt" timestamptz;
