import {canUseEmailAdministration} from "@/modules/atendimento/email-administration";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServiceCenterMember, getServiceCenterPermission } from "@/modules/atendimento/auth";

export async function POST() {
  const member = await getServiceCenterMember();
  if (!member?.active) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  const permission = await getServiceCenterPermission(member.organizationId, member.role);
  if (!permission.canView || !permission.canManage || !canUseEmailAdministration(member.role,permission)) return NextResponse.json({ error: "Somente a gestão pode cancelar a recuperação do histórico." }, { status: 403 });
  // Independent column: a worker's metadata checkpoint cannot undo this choice.
  try {
    const connection = await prisma.emailConnection.findFirst({
      where: { organizationId: member.organizationId, provider: "GMAIL", active: true },
      orderBy: { updatedAt: "desc" }, select: { id: true },
    });
    if (!connection) return NextResponse.json({ error: "Nenhuma conta Gmail conectada." }, { status: 404 });
    const result = await prisma.emailConnection.updateMany({
      where: { id: connection.id, organizationId: member.organizationId, provider: "GMAIL", active: true, historyImportCancelledAt: null },
      data: { historyImportCancelledAt: new Date() },
    });
    return NextResponse.json({ cancelled: true, connections: result.count, message: "Recuperação dos e-mails antigos cancelada. Os novos e-mails continuam chegando; os já importados foram mantidos." });
  } catch {
    return NextResponse.json({ error: "Não foi possível confirmar o cancelamento. Tente novamente." }, { status: 503 });
  }
}
