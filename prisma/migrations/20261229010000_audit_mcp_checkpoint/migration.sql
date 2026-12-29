CREATE TABLE IF NOT EXISTS "AuditEvidenceArchive" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,
 "sourceId" TEXT NOT NULL,
 "clientId" TEXT,
 payload JSONB NOT NULL,
 "savedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY ("organizationId",kind,"sourceId")
);
CREATE TABLE IF NOT EXISTS "AuditMcpCheckpoint" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE CASCADE,
 "runId" TEXT NOT NULL,
 key TEXT NOT NULL,
 payload JSONB NOT NULL,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY ("organizationId","runId",key)
);
CREATE INDEX IF NOT EXISTS "AuditMcpCheckpoint_client" ON "AuditMcpCheckpoint" ("organizationId","clientId","createdAt");
ALTER TABLE "AuditEvidenceArchive" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditMcpCheckpoint" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "AuditEvidenceArchive","AuditMcpCheckpoint" FROM anon,authenticated;

-- Freeze the pre-migration evidence before changing the transport or interface.
-- Source audits and their workflow remain untouched. Archives survive audit deletion.
INSERT INTO "AuditEvidenceArchive" ("organizationId",kind,"sourceId","clientId",payload)
SELECT a."organizationId",'AUDIT_BEFORE_MCP',a.id,a."clientId",
 jsonb_build_object('audit',to_jsonb(a),'client',jsonb_build_object('id',c.id,'name',c.name,'document',c.document),
 'findings',COALESCE((SELECT jsonb_agg(to_jsonb(f) ORDER BY f."createdAt",f.id) FROM "AuditFinding" f WHERE f."auditId"=a.id),'[]'::jsonb),
 'interactions',COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i."createdAt",i.id) FROM "AuditInteraction" i JOIN "AuditFinding" f ON f.id=i."findingId" WHERE f."auditId"=a.id),'[]'::jsonb),
 'checklist',COALESCE((SELECT jsonb_agg(to_jsonb(k) ORDER BY k.position) FROM "AuditChecklistItem" k WHERE k."auditId"=a.id),'[]'::jsonb),
 'files',COALESCE((SELECT jsonb_agg(to_jsonb(f)) FROM "AuditFile" f WHERE f."auditId"=a.id),'[]'::jsonb),
 'readings',COALESCE((SELECT jsonb_agg(to_jsonb(i)) FROM "AuditBatchItem" i JOIN "AuditBatch" b ON b.id=i."batchId" WHERE i."auditId"=a.id AND b."organizationId"=a."organizationId"),'[]'::jsonb))
FROM "Audit" a JOIN "Client" c ON c.id=a."clientId"
WHERE NOT EXISTS (SELECT 1 FROM "AuditEvidenceArchive" z WHERE z."organizationId"=a."organizationId" AND z.kind='CONTROL' AND z."sourceId"='BASELINE_V1')
ON CONFLICT ("organizationId",kind,"sourceId") DO NOTHING;

INSERT INTO "AuditEvidenceArchive" ("organizationId",kind,"sourceId","clientId",payload)
SELECT "organizationId",kind,fingerprint,COALESCE(result->>'clientId',result->'reading'->>'clientId'),result
FROM "HubAIArtifact" WHERE kind IN ('AUDIT_MCP_PILOT','AUDIT_MCP_BALANCES','AUDIT_MCP_COMPARE','AUDIT_MCP_REVIEW') AND status='READY' AND result IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "AuditEvidenceArchive" z WHERE z."organizationId"="HubAIArtifact"."organizationId" AND z.kind='CONTROL' AND z."sourceId"='BASELINE_V1')
ON CONFLICT ("organizationId",kind,"sourceId") DO NOTHING;

INSERT INTO "AuditEvidenceArchive" ("organizationId",kind,"sourceId",payload) SELECT id,'CONTROL','BASELINE_V1',jsonb_build_object('savedAt',NOW()) FROM "Organization" ON CONFLICT ("organizationId",kind,"sourceId") DO NOTHING;
