CREATE TABLE IF NOT EXISTS "HubReleaseReceipt" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
 day TEXT NOT NULL,
 "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "acknowledgedAt" TIMESTAMP(3),
 PRIMARY KEY ("organizationId","userId",day)
);
ALTER TABLE "HubReleaseReceipt" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "HubReleaseReceipt" FROM anon, authenticated;
