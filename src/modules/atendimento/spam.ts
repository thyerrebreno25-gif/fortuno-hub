import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { activeMailbox } from "./mailbox-archive";
import { emailChannel } from "./email-channel";
import { extractEmailAddresses, isRelaySender, routingFromStoredMessage } from "./email-routing-context";
export function spamRelayName(name: string | null | undefined) {
    const core = (name || "").split(/\s+via\s+/i)[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (/mercadolivre/.test(core))
        return "mercadolivre";
    if (/^(bwa|asaas|irecebi|contasimples|contaazul)/.test(core))
        return null;
    if (core.length < 8 || /^(financeiro|cobranca|cobrancas|operacoes|suporte|notificacoes|noreply|naoresponder|alertas|atendimento)$/.test(core))
        return null;
    return core.slice(0, 180);
}
type Sender = {
    senderEmail: string;
    senderName?: string | null;
    sourceSenderEmail?: string;
};
function identity(input: Sender) { const source = (input.sourceSenderEmail || input.senderEmail).trim().toLowerCase(); const actor = input.senderEmail.trim().toLowerCase(); const senderEmail = !isRelaySender(actor) && extractEmailAddresses(actor)[0] === actor ? actor : null; const relayEmail = /^(?:[^@]+@)(?:fortunogestao\.com\.br|organizebpo\.com)$/.test(source) ? source : null; const relayName = relayEmail ? spamRelayName(input.senderName) : null; return { senderEmail, relayEmail: relayName ? relayEmail : null, relayName }; }
export async function emailSenderIsSpam(organizationId: string, input: Sender) { const key = identity(input); if (!key.senderEmail && !key.relayName)
    return false; const rows = await prisma.$queryRaw<Array<{
    ruleKey: string;
}>> `SELECT "ruleKey" FROM "EmailSpamRule" WHERE "organizationId"=${organizationId} AND active=true AND (("senderEmail"=${key.senderEmail}) OR ("relayEmail"=${key.relayEmail} AND "relayName"=${key.relayName})) LIMIT 1`; return rows.length > 0; }
export async function learnEmailSpam(organizationId: string, userId: string, ticket: {
    id: string;
    senderEmail: string;
    senderName: string | null;
}) {
    const message = await prisma.serviceMessage.findFirst({ where: { ticketId: ticket.id, direction: "INBOUND" }, orderBy: { createdAt: "desc" } });
    const context = message ? routingFromStoredMessage(message) : { senderEmail: ticket.senderEmail, recipientEmails: [] };
    const key = identity({ senderEmail: context.senderEmail, sourceSenderEmail: message?.fromEmail || ticket.senderEmail, senderName: message?.fromName || ticket.senderName });
    if (!key.senderEmail && !key.relayName)
        return { learned: false, changed: 0 };
    const ruleKey = createHash("sha256").update(key.relayName ? key.relayEmail + "|" + key.relayName : key.senderEmail!).digest("hex");
    await prisma.$executeRaw `INSERT INTO "EmailSpamRule" ("organizationId","ruleKey","senderEmail","relayEmail","relayName","createdById") VALUES (${organizationId},${ruleKey},${key.senderEmail},${key.relayEmail},${key.relayName},${userId}) ON CONFLICT ("organizationId","ruleKey") DO UPDATE SET active=true,"senderEmail"=COALESCE(EXCLUDED."senderEmail","EmailSpamRule"."senderEmail"),"updatedAt"=NOW()`;
    const match = [];
    if (key.senderEmail) {
        match.push({ senderEmail: key.senderEmail });
        match.push({ messages: { some: { direction: "INBOUND" as const, providerMetadata: { path: ["emailRouting", "senderEmail"], equals: key.senderEmail } } } });
    }
    if (key.relayEmail && key.relayName) {
        match.push({ senderEmail: key.relayEmail, ...(key.relayName === "mercadolivre" ? { AND: [{ senderName: { contains: "mercado", mode: "insensitive" as const } }, { senderName: { contains: "livre", mode: "insensitive" as const } }] } : { senderName: { equals: ticket.senderName || "", mode: "insensitive" as const } }) });
    }
    const result = await prisma.serviceTicket.updateMany({ where: { organizationId, ...emailChannel, AND: [activeMailbox, { OR: match }], status: { notIn: ["SPAM", "RESOLVED"] } }, data: { status: "SPAM", isSpam: true, spamScore: 100 } });
    await prisma.auditLog.create({ data: { userId, action: "EMAIL_SPAM_RULE_LEARNED", entity: "EmailSpamRule", entityId: organizationId, afterData: { ruleKey, changed: result.count, sourceTicketId: ticket.id } } });
    return { learned: true, changed: result.count };
}
export async function forgetEmailSpam(organizationId: string, ticket: {
    id: string;
    senderEmail: string;
    senderName: string | null;
}) { const message = await prisma.serviceMessage.findFirst({ where: { ticketId: ticket.id, direction: "INBOUND" }, orderBy: { createdAt: "desc" } }); const context = message ? routingFromStoredMessage(message) : ticket; const key = identity({ senderEmail: context.senderEmail, sourceSenderEmail: message?.fromEmail || ticket.senderEmail, senderName: message?.fromName || ticket.senderName }); await prisma.$executeRaw `UPDATE "EmailSpamRule" SET active=false,"updatedAt"=NOW() WHERE "organizationId"=${organizationId} AND (("senderEmail"=${key.senderEmail}) OR ("relayEmail"=${key.relayEmail} AND "relayName"=${key.relayName}))`; }
