import {gmailReceivingStart} from "@/modules/atendimento/gmail/receiving-policy";
import {canUseEmailAdministration} from "@/modules/atendimento/email-administration";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServiceCenterMember, getServiceCenterPermission } from "@/modules/atendimento/auth";

export async function GET() {
  const member = await getServiceCenterMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  const permission = await getServiceCenterPermission(member.organizationId, member.role);
  if (!permission.canView) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const connection = await prisma.emailConnection.findFirst({
    where: { organizationId: member.organizationId, provider: "GMAIL", active: true },
    orderBy: { updatedAt: "desc" },
    select: { id: true, email: true, active: true, externalId: true, lastSyncAt: true, tokenExpiresAt: true, watchExpiresAt: true, createdAt: true, updatedAt: true, metadata: true, historyImportCancelledAt: true },
  });
  const sync = connection ? await prisma.managementSyncState.findUnique({ where: { id: "gmail-" + connection.id }, select: { lastError: true, lastStartedAt: true, lastFinishedAt: true, leaseUntil: true } }) : null;
  const metadata = connection?.metadata && typeof connection.metadata === "object" && !Array.isArray(connection.metadata) ? connection.metadata : {};
  const receivingStartsAt=gmailReceivingStart(metadata)?.toISOString()||null;
  const scheduled=Boolean(receivingStartsAt&&new Date(receivingStartsAt)>new Date());
  const historyCancelled = Boolean(connection?.historyImportCancelledAt);
  const recovering = Boolean(connection && !historyCancelled && metadata.inboxBackfillComplete !== true);
  const safe = connection ? { ...connection, metadata: undefined } : null;
  const watchActive = Boolean(connection?.watchExpiresAt && connection.watchExpiresAt.getTime() > Date.now());
  return NextResponse.json({ sync, recovering, historyCancelled, watchActive, receivingStartsAt, scheduled, connected: Boolean(connection), connection: safe, canManage: permission.canManage&&canUseEmailAdministration(member.role,permission) });
}
