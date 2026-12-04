import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServiceCenterMember, getServiceCenterPermission } from "@/modules/atendimento/auth";
import { emailChannel } from "@/modules/atendimento/email-channel";
import { clearEmailReadState, saveEmailReadState } from "@/modules/atendimento/read-state";
export async function POST(request: Request, context: {
    params: Promise<{
        id: string;
    }>;
}) {
    const member = await getServiceCenterMember();
    if (!member?.active)
        return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
    const permission = await getServiceCenterPermission(member.organizationId, member.role);
    if (!permission.canView)
        return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    let messageId: unknown;
    try {
        messageId = (await request.json()).messageId;
    }
    catch {
        return NextResponse.json({ error: "Mensagem inválida." }, { status: 400 });
    }
    if (typeof messageId !== "string" || !messageId || messageId.length > 200)
        return NextResponse.json({ error: "Mensagem inválida." }, { status: 400 });
    const { id } = await context.params;
    const ticket = await prisma.serviceTicket.findFirst({ where: { id, organizationId: member.organizationId, ...emailChannel }, select: { id: true, messages: { where: { id: messageId, direction: "INBOUND" }, select: { id: true, createdAt: true }, take: 1 } } });
    if (!ticket?.messages[0])
        return NextResponse.json({ error: "Mensagem não encontrada." }, { status: 404 });
    try {
        await saveEmailReadState(member.organizationId, member.userId, id, ticket.messages[0]);
        return NextResponse.json({ ok: true, cursor: ticket.messages[0] }, { headers: { "Cache-Control": "private, no-store" } });
    }
    catch {
        return NextResponse.json({ error: "Não foi possível registrar a leitura. Tente abrir o e-mail novamente." }, { status: 503 });
    }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
    const member = await getServiceCenterMember();
    if (!member?.active) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
    const permission = await getServiceCenterPermission(member.organizationId, member.role);
    if (!permission.canView) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    const { id } = await context.params;
    const ticket = await prisma.serviceTicket.findFirst({
        where: { id, organizationId: member.organizationId, ...emailChannel }, select: { id: true },
    });
    if (!ticket) return NextResponse.json({ error: "E-mail não encontrado." }, { status: 404 });
    try {
        await clearEmailReadState(member.organizationId, member.userId, id);
        return NextResponse.json({ ok: true, isUnread: true }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
        return NextResponse.json({ error: "Não foi possível marcar o e-mail como não lido. Tente novamente." }, { status: 503 });
    }
}
