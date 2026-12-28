import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAccountMember } from "@/modules/account/server/account-auth";
import { AUDIT_CELEBRATION, auditCelebrationActive, auditCelebrationReceiptId } from "@/modules/notifications/audit-celebration";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  try {
    const member = await getAccountMember();
    if (!member || member.role === "CLIENT") return NextResponse.json({ error: "Acesso restrito à equipe." }, { status: 403, headers });
    const now = new Date();
    const eligible = auditCelebrationActive(now);
    const receipt = eligible ? await prisma.auditLog.findUnique({
      where: { id: auditCelebrationReceiptId(member.organizationId, member.userId) }, select: { id: true },
    }) : null;
    return NextResponse.json({ ...AUDIT_CELEBRATION, scope: `${member.organizationId}:${member.userId}`, now: now.toISOString(), eligible, acknowledged: Boolean(receipt) }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar o comunicado." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  try {
    const member = await getAccountMember();
    if (!member || member.role === "CLIENT") return NextResponse.json({ error: "Acesso restrito à equipe." }, { status: 403, headers });
    const body = await request.json().catch(() => null);
    // Late receipts are accepted so a dismissal during a connection failure can be retried.
    if (body?.id !== AUDIT_CELEBRATION.id || Date.now() < Date.parse(AUDIT_CELEBRATION.startsAt)) {
      return NextResponse.json({ error: "Comunicado indisponível." }, { status: 400, headers });
    }
    await prisma.auditLog.upsert({
      where: { id: auditCelebrationReceiptId(member.organizationId, member.userId) }, update: {},
      create: {
        id: auditCelebrationReceiptId(member.organizationId, member.userId), userId: member.userId,
        action: "HUB_ANNOUNCEMENT_DISMISSED", entity: "Organization", entityId: member.organizationId,
        afterData: { announcementId: AUDIT_CELEBRATION.id },
      },
    });
    return NextResponse.json({ acknowledged: true }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar o fechamento." }, { status: 503, headers });
  }
}
