CREATE TABLE IF NOT EXISTS "EmailReadState" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"(id) ON DELETE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
 "ticketId" TEXT NOT NULL REFERENCES "ServiceTicket"(id) ON DELETE CASCADE,
 "messageId" TEXT NOT NULL,
 "messageCreatedAt" TIMESTAMPTZ(3) NOT NULL,
 PRIMARY KEY ("ticketId","userId")
);
CREATE INDEX IF NOT EXISTS "EmailReadState_organizationId_userId_idx" ON "EmailReadState" ("organizationId","userId");
ALTER TABLE "EmailReadState" ENABLE ROW LEVEL SECURITY;
