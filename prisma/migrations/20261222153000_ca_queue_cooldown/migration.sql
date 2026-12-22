-- Provider cooldowns are evidence of an actual 429, not local queue pressure.
ALTER TABLE "ContaAzulRequestThrottle" ADD COLUMN IF NOT EXISTS "providerRetryAt" timestamptz;
ALTER TABLE "ContaAzulRequestThrottle" ADD COLUMN IF NOT EXISTS "reservationId" text;
