CREATE TABLE IF NOT EXISTS "OperationAdHocTime" (
 id TEXT PRIMARY KEY,
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
 "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE RESTRICT,
 day TEXT NOT NULL CHECK (day ~ '^\d{4}-\d{2}-\d{2}$'),
 "startedAt" TIMESTAMP(3) NOT NULL,
 "endedAt" TIMESTAMP(3),
 seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds >= 0),
 CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt")
);
CREATE UNIQUE INDEX IF NOT EXISTS "OperationAdHocTime_running" ON "OperationAdHocTime" ("organizationId","userId") WHERE "endedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "OperationAdHocTime_period" ON "OperationAdHocTime" ("organizationId",day,"userId","clientId");
ALTER TABLE "OperationAdHocTime" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "OperationAdHocTime" FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.fortuno_close_ad_hoc_timers() RETURNS bigint LANGUAGE sql SET search_path=public AS $$
 WITH closed AS (
  UPDATE "OperationAdHocTime" SET "endedAt"=(day||' 23:00:00')::timestamp,
   seconds=GREATEST(0,FLOOR(EXTRACT(EPOCH FROM ((day||' 23:00:00')::timestamp-"startedAt"))))::int
  WHERE "endedAt" IS NULL AND (day||' 23:00:00')::timestamp <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') RETURNING id
 ) SELECT COUNT(*) FROM closed;
$$;
REVOKE ALL ON FUNCTION public.fortuno_close_ad_hoc_timers() FROM PUBLIC, anon, authenticated;
