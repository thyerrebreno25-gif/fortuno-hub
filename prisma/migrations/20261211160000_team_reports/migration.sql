
CREATE TABLE IF NOT EXISTS "OperatorTeamReportConfig" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 team TEXT NOT NULL CHECK (team IN ('Elite do Fluxo','Força Tática Financeira')),
 revision TEXT NOT NULL, "configuredById" TEXT NOT NULL, "destinationName" TEXT NOT NULL,
 "spaceName" TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT false,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("organizationId",team), UNIQUE ("organizationId","spaceName")
);
CREATE TABLE IF NOT EXISTS "OperatorTeamReportDelivery" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 team TEXT NOT NULL, day TEXT NOT NULL, "configRevision" TEXT NOT NULL,
 snapshot JSONB NOT NULL, "imageBase64" TEXT, "attachmentRef" JSONB,
 status TEXT NOT NULL DEFAULT 'READY', attempts INTEGER NOT NULL DEFAULT 0,
 "leaseId" TEXT, "leaseUntil" TIMESTAMP(3), "retryAt" TIMESTAMP(3),
 "lastError" TEXT, "sentAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("organizationId",team,day)
);
ALTER TABLE "OperatorTeamReportConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OperatorTeamReportDelivery" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "OperatorTeamReportConfig","OperatorTeamReportDelivery" FROM anon,authenticated;

-- Initial destinations verified in the Hub's Google Chat space picker.
-- Limit this data setup to the existing management destination of this operation.
-- Never overwrite a team's later changes, disablement or responsible connection.
INSERT INTO "OperatorTeamReportConfig" ("organizationId",team,revision,"configuredById","destinationName","spaceName",enabled)
SELECT c."organizationId",v.team,md5(c."organizationId"||v.team||'initial-team-report-v1'),c."configuredById",v.name,v.space,true
FROM "OperatorReportConfig" c
JOIN "OrganizationMember" m ON m."organizationId"=c."organizationId" AND m."userId"=c."configuredById" AND m.active=true AND m.role::text IN ('MASTER','ADMIN')
JOIN "OperatorReportGoogleConnection" g ON g."organizationId"=c."organizationId" AND g."userId"=c."configuredById" AND g.status='CONNECTED'
CROSS JOIN (VALUES
 ('Elite do Fluxo','Squad EDF | Elite do Fluxo','spaces/AAQAXJcZtI8'),
 ('Força Tática Financeira','Squad FTF | Força Tática Financeira','spaces/AAQALvAVC7Y')
) AS v(team,name,space)
WHERE c."spaceName"='spaces/AAQA1AD8iwA'
ON CONFLICT DO NOTHING;
