ALTER TABLE "HubAIProvider" ADD COLUMN IF NOT EXISTS "selectedProvider" text NOT NULL DEFAULT 'OPENAI' CHECK ("selectedProvider" IN ('OPENAI','ANTHROPIC'));
ALTER TABLE "HubAIProvider" ADD COLUMN IF NOT EXISTS "encryptedApiKey" text;
ALTER TABLE "HubAIProvider" ADD COLUMN IF NOT EXISTS "workspaceId" text;
