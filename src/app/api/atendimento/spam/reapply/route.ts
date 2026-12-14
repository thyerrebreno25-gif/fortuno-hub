import {canUseEmailAdministration} from "@/modules/atendimento/email-administration";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServiceCenterMember, getServiceCenterPermission, SERVICE_CENTER_MANAGER_ROLES } from "@/modules/atendimento/auth";
import { emailChannel } from "@/modules/atendimento/email-channel";
import { learnEmailSpam } from "@/modules/atendimento/spam";
export const maxDuration = 240;
export async function POST() { const m = await getServiceCenterMember(); if (!m?.active)
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 }); const p = await getServiceCenterPermission(m.organizationId, m.role); if (!canUseEmailAdministration(m.role,p) || !p.canView || !p.canEdit || !(p.canManage || SERVICE_CENTER_MANAGER_ROLES.has(m.role)))
    return NextResponse.json({ error: "Somente a gestão pode reaplicar regras de spam." }, { status: 403 }); try {
    const tickets = await prisma.serviceTicket.findMany({ where: { organizationId: m.organizationId, ...emailChannel, status: "SPAM", history: { some: { userId: { not: null }, type: "STATUS_CHANGED", metadata: { path: ["status"], equals: "SPAM" } } } }, select: { id: true, senderEmail: true, senderName: true }, take: 200, orderBy: { updatedAt: "desc" } });
    let rules = 0, changed = 0;
    for (const ticket of tickets) {
        const result = await learnEmailSpam(m.organizationId, m.userId, ticket);
        if (result.learned)
            rules++;
        changed += result.changed;
    }
    return NextResponse.json({ checked: tickets.length, rules, changed });
}
catch {
    return NextResponse.json({ error: "Não foi possível reaplicar todas as regras. As alterações concluídas foram preservadas; tente novamente." }, { status: 503 });
} }
