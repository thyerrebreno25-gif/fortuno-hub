import {canUseEmailAdministration} from "@/modules/atendimento/email-administration";
import {routingFromStoredMessage} from "@/modules/atendimento/email-routing-context";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServiceCenterMember, getServiceCenterPermission, SERVICE_CENTER_MANAGER_ROLES } from "@/modules/atendimento/auth";
import { triagePolicySchema, domainIsShared } from "@/modules/atendimento/routing/triage-policy";
import { readEmailTriagePolicy } from "@/modules/atendimento/routing/triage-store";
import { evaluateEmailTriage } from "@/modules/atendimento/routing/triage-engine";
export const maxDuration = 60;
class TriageInputError extends Error {
}
function failure(error: unknown, message: string) { if (error instanceof TriageInputError)
    return NextResponse.json({ error: error.message }, { status: 400 }); if (error instanceof SyntaxError || error instanceof Error && error.name === "ZodError")
    return NextResponse.json({ error: "Confira o formato e os identificadores das regras." }, { status: 400 }); return NextResponse.json({ error: message }, { status: 503 }); }
async function access() { const member = await getServiceCenterMember(); if (!member?.active)
    return null; const p = await getServiceCenterPermission(member.organizationId, member.role); return canUseEmailAdministration(member.role,p) && p.canView && p.canEdit && (p.canManage || SERVICE_CENTER_MANAGER_ROLES.has(member.role)) ? member : null; }
const fingerprint = (policy: unknown) => createHash("sha256").update(JSON.stringify({ ...policy as object, mode: "SIMULATION" })).digest("hex");
async function validate(raw: unknown, org: string) { const policy = triagePolicySchema.parse(raw); const ids = policy.rules.filter(r => r.approved && r.kind === "CLIENT").map(r => r.clientId); const clients = await prisma.client.findMany({ where: { organizationId: org, active: true, id: { in: ids.filter((id): id is string => Boolean(id)) } }, select: { id: true } }); const allowed = new Set(clients.map(c => c.id)); for (const r of policy.rules) {
    if (!r.approved)
        continue;
    if (r.kind === "CLIENT" && (!r.clientId || !allowed.has(r.clientId)))
        throw new TriageInputError("Vincule cada regra aprovada a um cliente ativo desta organização.");
    if (![...r.emails, ...r.domains, ...r.documents, ...r.names].length)
        throw new TriageInputError("Informe ao menos um identificador por regra aprovada.");
    if (r.documents.some(d => ![11, 14].includes(d.replace(/\D/g, "").length)))
        throw new TriageInputError("Use um CNPJ ou CPF completo.");
    if (r.names.some(n => n.trim().length < 5))
        throw new TriageInputError("Use uma razão social ou nome específico com ao menos cinco caracteres.");
    if (r.domains.some(d => !/^@?(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(d)))
        throw new TriageInputError("Confira os domínios informados.");
    if (r.emails.some(e => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))
        throw new TriageInputError("Confira os endereços de e-mail.");
    if (r.domains.some(d => domainIsShared(d)))
        throw new TriageInputError("Domínios públicos ou compartilhados não podem identificar ou bloquear um cliente. Use endereço exato, documento ou razão social.");
} return policy; }
export async function GET() { const m = await access(); if (!m)
    return NextResponse.json({ error: "Sem permissão para gerenciar triagem." }, { status: 403 }); try {
    const [saved, clients] = await Promise.all([readEmailTriagePolicy(m.organizationId), prisma.client.findMany({ where: { organizationId: m.organizationId, active: true }, select: { id: true, name: true, document: true, serviceAliases: true }, orderBy: { name: "asc" } })]);
    return NextResponse.json({ ...saved, clients }, { headers: { "Cache-Control": "private, no-store" } });
}
catch {
    return NextResponse.json({ error: "Não foi possível consultar a configuração de triagem." }, { status: 503 });
} }
export async function POST(request: Request) { const m = await access(); if (!m)
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 }); try {
    const body = await request.json();
    const policy = await validate(body.policy, m.organizationId);
    const [clients, identities, tickets, members] = await Promise.all([prisma.client.findMany({ where: { organizationId: m.organizationId, active: true } }), prisma.clientEmailIdentity.findMany({ where: { active: true, client: { organizationId: m.organizationId, active: true } }, select: { clientId: true, normalizedEmail: true } }), prisma.serviceTicket.findMany({ where: { organizationId: m.organizationId, source: "GMAIL" }, orderBy: { receivedAt: "desc" }, take: 30, include: { messages: { where: { direction: "INBOUND" }, orderBy: { receivedAt: "desc" }, take: 1, include: { attachments: { select: { name: true } } } } } }), prisma.organizationMember.findMany({ where: { organizationId: m.organizationId, active: true, role: { not: "CLIENT" } }, select: { userId: true, user: { select: { name: true } } } })]);
    const active = new Set(members.map(row => row.userId));
    const rows = tickets.flatMap(t => { const msg = t.messages[0]; if (!msg)
        return []; const decision = evaluateEmailTriage({ ...routingFromStoredMessage(msg), subject: msg.subject || t.subject, textBody: msg.textBody || "", htmlBody: msg.htmlBody || "",  attachmentNames: msg.attachments.map(a => a.name) }, clients, identities, policy); if (decision.assignedToId && !active.has(decision.assignedToId)) {
        decision.assignedToId = null;
        decision.reviewRequired = true;
    } return [{ id: t.id, subject: ["SECURITY", "RESTRICTED"].includes(decision.category) ? "Conteúdo restrito" : t.subject, currentClientId: t.clientId, assigneeName: members.find(row => row.userId === decision.assignedToId)?.user.name || null, ...decision }]; });
    const hash = fingerprint(policy);
    await prisma.auditLog.create({ data: { userId: m.userId, action: "EMAIL_TRIAGE_SIMULATION", entity: "EmailTriagePolicy", entityId: m.organizationId, afterData: { hash, checked: rows.length } } });
    return NextResponse.json({ rows, hash, notice: "Simulação: nenhum e-mail foi alterado ou enviado." });
}
catch (error) {
    return failure(error, "Não foi possível simular os e-mails. Tente novamente.");
} }
export async function PATCH(request: Request) {
    const m = await access();
    if (!m)
        return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    try {
        const body = await request.json(), policy = await validate(body.policy, m.organizationId);
        if (policy.mode === "AUTOMATIC"&&policy.assignAutomatically) {
            const simulations = await prisma.auditLog.findMany({ where: { entity: "EmailTriagePolicy", entityId: m.organizationId, action: "EMAIL_TRIAGE_SIMULATION", createdAt: { gte: new Date(Date.now() - 86400000) } }, orderBy: { createdAt: "desc" }, take: 20, select: { afterData: true } });
            if (!simulations.some(row => { const data = row.afterData as {
                hash?: string;
                checked?: number;
            } | null; return data?.hash === fingerprint(policy) && Number(data.checked) > 0; }))
                return NextResponse.json({ error: "Simule esta configuração com e-mails reais antes de ativar o automático." }, { status: 409 });
        }
        const saved = await prisma.$transaction(async (tx) => { await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtext(${"email-triage:" + m.organizationId}))`; const rows = await tx.$queryRaw<Array<{
            policy: unknown;
            updatedAt: Date;
        }>> `SELECT policy,"updatedAt" FROM "EmailTriagePolicy" WHERE "organizationId"=${m.organizationId} FOR UPDATE`; if ((rows[0]?.updatedAt.toISOString() || null) !== (body.expectedUpdatedAt || null))
            throw new TriageInputError("A configuração mudou. Reabra a tela antes de salvar."); await tx.$executeRaw `INSERT INTO "EmailTriagePolicy" ("organizationId",policy,"updatedById") VALUES (${m.organizationId},${JSON.stringify(policy)}::jsonb,${m.userId}) ON CONFLICT ("organizationId") DO UPDATE SET policy=EXCLUDED.policy,"updatedById"=EXCLUDED."updatedById","updatedAt"=NOW()`; await tx.auditLog.create({ data: { userId: m.userId, action: "EMAIL_TRIAGE_UPDATED", entity: "EmailTriagePolicy", entityId: m.organizationId, beforeData: rows[0]?.policy as never, afterData: policy } }); return true; });
        return NextResponse.json({ ok: saved });
    }
    catch (error) {
        return failure(error, "Não foi possível salvar a triagem. Tente novamente.");
    }
}
