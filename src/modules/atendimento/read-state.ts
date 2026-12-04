import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { EmailReadCursor } from "./read-cursor";
// Use ingestion time rather than email date, so a newly imported reply with an old date is still unread.
export async function emailReadStates(organizationId: string, userId: string, ticketIds: string[]) {
    if (!ticketIds.length)
        return new Map<string, EmailReadCursor>();
    const rows = await prisma.$queryRaw<Array<{
        ticketId: string;
        messageId: string;
        messageCreatedAt: Date;
    }>> `SELECT "ticketId","messageId","messageCreatedAt" FROM "EmailReadState" WHERE "organizationId"=${organizationId} AND "userId"=${userId} AND "ticketId" IN (${Prisma.join(ticketIds)})`;
    return new Map(rows.map(row => [row.ticketId, { id: row.messageId, createdAt: row.messageCreatedAt }]));
}
export async function saveEmailReadState(organizationId: string, userId: string, ticketId: string, cursor: EmailReadCursor) {
    await prisma.$executeRaw `INSERT INTO "EmailReadState" ("organizationId","userId","ticketId","messageId","messageCreatedAt") VALUES (${organizationId},${userId},${ticketId},${cursor.id},${new Date(cursor.createdAt)}) ON CONFLICT ("ticketId","userId") DO UPDATE SET "messageId"=EXCLUDED."messageId","messageCreatedAt"=EXCLUDED."messageCreatedAt" WHERE (EXCLUDED."messageCreatedAt",EXCLUDED."messageId" COLLATE "C") > ("EmailReadState"."messageCreatedAt","EmailReadState"."messageId" COLLATE "C")`;
}

export async function clearEmailReadState(organizationId: string, userId: string, ticketId: string) {
    await prisma.$executeRaw`DELETE FROM "EmailReadState" WHERE "organizationId"=${organizationId} AND "userId"=${userId} AND "ticketId"=${ticketId}`;
}
