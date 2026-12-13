
CREATE TABLE IF NOT EXISTS "WhatsAppMediaArchive" (
 "attachmentId" TEXT PRIMARY KEY REFERENCES "ServiceAttachment"(id) ON DELETE CASCADE,
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "connectionId" TEXT, "accountRecipient" TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING',
 priority INTEGER NOT NULL DEFAULT 100, attempts INTEGER NOT NULL DEFAULT 0,
 "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "leaseId" TEXT, "leaseUntil" TIMESTAMP(3),
 "storageBucket" TEXT, "storagePath" TEXT, sha256 TEXT,
 "archivedAt" TIMESTAMP(3), "retainUntil" TIMESTAMP(3),
 "lastError" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "WhatsAppMediaArchive_pending_idx" ON "WhatsAppMediaArchive"(status,"nextAttemptAt",priority DESC);
CREATE INDEX IF NOT EXISTS "WhatsAppMediaArchive_org_idx" ON "WhatsAppMediaArchive"("organizationId",status);
ALTER TABLE "WhatsAppMediaArchive" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "WhatsAppMediaArchive" FROM anon,authenticated;

CREATE OR REPLACE FUNCTION public.fortuno_queue_whatsapp_attachment(target TEXT, importance INTEGER DEFAULT 100)
RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 INSERT INTO "WhatsAppMediaArchive" ("attachmentId","organizationId","connectionId","accountRecipient",priority,status,"storageBucket","storagePath","archivedAt","retainUntil")
 SELECT a.id,t."organizationId",c.id,t."recipientEmail",importance,
  CASE WHEN a."storagePath" IS NOT NULL THEN 'SAVED' ELSE 'PENDING' END,
  CASE WHEN a."storagePath" LIKE t."organizationId"||'/whatsapp-archive/%' THEN 'whatsapp-archive' WHEN a."storagePath" IS NOT NULL THEN 'whatsapp-attachments' ELSE NULL END,
  a."storagePath",CASE WHEN a."storagePath" IS NOT NULL THEN CURRENT_TIMESTAMP ELSE NULL END,
  CASE WHEN a."storagePath" IS NOT NULL THEN CURRENT_TIMESTAMP+INTERVAL '6 months' ELSE NULL END
 FROM "ServiceAttachment" a JOIN "ServiceMessage" m ON m.id=a."messageId" JOIN "ServiceTicket" t ON t.id=m."ticketId"
 LEFT JOIN "WhatsAppConnection" c ON c."organizationId"=t."organizationId"
 WHERE a.id=target AND t.source::text='WHATSAPP_API'
  AND (a."externalAttachmentId" LIKE 'uazapi:%' OR a."storagePath" IS NOT NULL)
 ON CONFLICT ("attachmentId") DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.fortuno_queue_whatsapp_attachment(TEXT,INTEGER) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.fortuno_archive_new_whatsapp_attachment()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM public.fortuno_queue_whatsapp_attachment(NEW.id,100);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fortuno_archive_new_whatsapp_attachment() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS fortuno_whatsapp_attachment_archive ON "ServiceAttachment";
CREATE TRIGGER fortuno_whatsapp_attachment_archive AFTER INSERT OR UPDATE OF "externalAttachmentId","storagePath" ON "ServiceAttachment"
 FOR EACH ROW EXECUTE FUNCTION public.fortuno_archive_new_whatsapp_attachment();

CREATE OR REPLACE FUNCTION public.fortuno_protect_retained_whatsapp_attachment()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "WhatsAppMediaArchive" WHERE "attachmentId"=OLD.id AND status='SAVED' AND "retainUntil">CURRENT_TIMESTAMP)
  AND (TG_OP='DELETE' OR NEW."storagePath" IS DISTINCT FROM OLD."storagePath") THEN
  RAISE EXCEPTION 'Arquivo protegido pelo período mínimo de retenção de seis meses.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fortuno_protect_retained_whatsapp_attachment() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS fortuno_whatsapp_attachment_retention ON "ServiceAttachment";
CREATE TRIGGER fortuno_whatsapp_attachment_retention BEFORE DELETE OR UPDATE OF "storagePath" ON "ServiceAttachment"
 FOR EACH ROW EXECUTE FUNCTION public.fortuno_protect_retained_whatsapp_attachment();

-- Recover available files from the last six calendar months without waiting for an operator.
-- NOT EXISTS keeps this idempotent and avoids rescanning archived jobs on every deploy.
DO $$ DECLARE file RECORD; BEGIN
 FOR file IN SELECT a.id FROM "ServiceAttachment" a JOIN "ServiceMessage" m ON m.id=a."messageId" JOIN "ServiceTicket" t ON t.id=m."ticketId"
 WHERE t.source::text='WHATSAPP_API' AND (m."receivedAt">=CURRENT_TIMESTAMP-INTERVAL '6 months' OR a."storagePath" IS NOT NULL)
  AND (a."externalAttachmentId" LIKE 'uazapi:%' OR a."storagePath" IS NOT NULL)
  AND NOT EXISTS(SELECT 1 FROM "WhatsAppMediaArchive" q WHERE q."attachmentId"=a.id)
 LOOP PERFORM public.fortuno_queue_whatsapp_attachment(file.id,10); END LOOP;
END $$;
