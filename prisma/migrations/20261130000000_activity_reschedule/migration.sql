-- Keep the routine occurrence identity independent of its effective work date.
ALTER TABLE "OperationActivity" ADD COLUMN IF NOT EXISTS "occurrenceDate" TIMESTAMP(3);
ALTER TABLE "OperationActivity" ADD COLUMN IF NOT EXISTS "rescheduledAt" TIMESTAMP(3);
UPDATE "OperationActivity" SET "occurrenceDate"="scheduledDate"
 WHERE "clientProcessId" IS NOT NULL AND "occurrenceDate" IS NULL AND "scheduledDate" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "OperationActivity_clientProcessId_occurrenceDate_key"
 ON "OperationActivity" ("clientProcessId","occurrenceDate");
ALTER TABLE "OperationActivity" DROP CONSTRAINT IF EXISTS "OperationActivity_clientProcessId_scheduledDate_key";
DROP INDEX IF EXISTS "OperationActivity_clientProcessId_scheduledDate_key";
-- Also covers inserts from an older deployment during a rolling release.
CREATE OR REPLACE FUNCTION public.operation_activity_occurrence_date() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW."clientProcessId" IS NOT NULL AND NEW."occurrenceDate" IS NULL THEN
  NEW."occurrenceDate" := NEW."scheduledDate";
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS operation_activity_occurrence_date ON "OperationActivity";
CREATE TRIGGER operation_activity_occurrence_date BEFORE INSERT OR UPDATE ON "OperationActivity"
 FOR EACH ROW EXECUTE FUNCTION public.operation_activity_occurrence_date();
