import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { accountMessageWhere, currentWhatsAppAccount } from "./account-scope";
export async function unreadCounts(organizationId: string, userId: string, ticketId?: string) {
  const account = await currentWhatsAppAccount(organizationId);
  const recipient = account.recipient;
  if (!recipient || account.connection?.status !== "CONNECTED" || account.connection.expiresAt && account.connection.expiresAt <= new Date()) return new Map<string, number>();
  const rows = await prisma.$queryRaw<Array<{ ticketId: string; count: number }>>(Prisma.sql`
    SELECT t.id AS "ticketId", GREATEST(COUNT(m.id)::int, CASE WHEN r."lastMessageId" LIKE 'unread:%' THEN 1 ELSE 0 END)::int AS count
    FROM "ServiceTicket" t
    LEFT JOIN "WhatsAppOperationStart" baseline ON baseline."organizationId"=t."organizationId" AND baseline."accountRecipient"=t."recipientEmail"
    LEFT JOIN "WhatsAppReadState" r ON r."ticketId"=t.id AND r."organizationId"=${organizationId} AND r."userId"=${userId}
    LEFT JOIN "ServiceMessage" m ON m."ticketId"=t.id AND m.direction::text='INBOUND'
      AND (baseline."startedAt" IS NULL OR m."receivedAt">baseline."startedAt")
      AND (m."providerMetadata"->>'accountPhone'=${account.connection?.phone} OR m."externalMessageId" LIKE ${`uazapi:${account.connection?.phone}:%`})
      AND (r."ticketId" IS NULL OR CASE WHEN r."lastMessageId" LIKE 'unread:%'
        THEN (m."receivedAt",m.id)>=(r."readAt",substring(r."lastMessageId" from 8))
        ELSE (m."receivedAt",m.id)>(r."readAt",r."lastMessageId") END)
    WHERE t."organizationId"=${organizationId} AND t.source::text='WHATSAPP_API' AND t."recipientEmail"=${recipient}
      AND t."mergedIntoId" IS NULL AND t."isSpam"=false
      ${ticketId?Prisma.sql`AND t.id = ${ticketId}`:Prisma.empty}
    GROUP BY t.id,r."lastMessageId"
    HAVING COUNT(m.id)>0 OR r."lastMessageId" LIKE 'unread:%'
  `);
  return new Map(rows.map(row => [row.ticketId, Number(row.count)]));
}
export async function markConversationRead(organizationId: string, userId: string, ticketId: string, messageId: string) {
  const account = await currentWhatsAppAccount(organizationId);
  const message = await conversationMarker(account,ticketId,messageId);
  if (!message) return null;
  // Only advance to the last message actually rendered. A later arrival remains unread.
  await prisma.$executeRaw`INSERT INTO "WhatsAppReadState" ("organizationId", "userId", "ticketId", "readAt", "lastMessageId")
    VALUES (${organizationId}, ${userId}, ${ticketId}, ${message.receivedAt}, ${message.id})
    ON CONFLICT ("organizationId", "userId", "ticketId") DO UPDATE SET "readAt" = EXCLUDED."readAt", "lastMessageId" = EXCLUDED."lastMessageId"
    WHERE "WhatsAppReadState"."lastMessageId" LIKE 'unread:%' OR ("WhatsAppReadState"."readAt", "WhatsAppReadState"."lastMessageId") < (EXCLUDED."readAt", EXCLUDED."lastMessageId")`;
  return (await unreadCounts(organizationId, userId, ticketId)).get(ticketId) || 0;
}

export async function latestConversationDirections(organizationId: string, ticketIds: string[]) {
  if (!ticketIds.length) return new Map<string, string>();
  const rows = await prisma.$queryRaw<Array<{ticketId: string; direction: string}>>(Prisma.sql`
    SELECT t.id AS "ticketId", last.direction::text AS direction
    FROM "ServiceTicket" t
    CROSS JOIN LATERAL (SELECT m.direction FROM "ServiceMessage" m WHERE m."ticketId" = t.id AND m.direction::text <> 'INTERNAL' AND COALESCE(m."providerMetadata"->>'type','') <> 'WHATSAPP_SURVEY' ORDER BY m."receivedAt" DESC, m.id DESC LIMIT 1) last
    WHERE t."organizationId" = ${organizationId} AND t.id IN (${Prisma.join(ticketIds)})
  `);
  return new Map(rows.map(row => [row.ticketId, row.direction]));
}

/** A private bookmark, never a provider read receipt or a change for another operator. */
export async function markConversationUnread(organizationId:string,userId:string,ticketId:string,messageId:string){
 const account=await currentWhatsAppAccount(organizationId);
 if(!account.recipient)return null;
 const message=await conversationMarker(account,ticketId,messageId);
 if(!message)return null;
 const marker="unread:"+message.id;
 await prisma.$executeRaw`INSERT INTO "WhatsAppReadState" ("organizationId","userId","ticketId","readAt","lastMessageId")
  VALUES (${organizationId},${userId},${ticketId},${message.receivedAt},${marker})
  ON CONFLICT ("organizationId","userId","ticketId") DO UPDATE SET "readAt"=EXCLUDED."readAt","lastMessageId"=EXCLUDED."lastMessageId"`;
 return (await unreadCounts(organizationId,userId,ticketId)).get(ticketId)||1;
}

async function conversationMarker(account:Awaited<ReturnType<typeof currentWhatsAppAccount>>,ticketId:string,messageId:string){
 if(!account.recipient)return null;
 const ticket=await prisma.serviceTicket.findFirst({where:{id:ticketId,...account.where,mergedIntoId:null,isSpam:false},select:{senderEmail:true}});
 if(!ticket)return null;
 return prisma.serviceMessage.findFirst({where:{id:messageId,ticket:{...account.where,senderEmail:ticket.senderEmail},direction:{not:"INTERNAL"},...accountMessageWhere(account.connection)},select:{id:true,receivedAt:true}});
}
