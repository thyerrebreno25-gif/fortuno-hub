import {attachDailyStatus} from "@/modules/audit/server/daily-collection";
import {auditAssigneeWhere} from "@/modules/audit/server/assignees";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRolePermissions } from "@/modules/permissions/permissions";
import { getAuditMember, isAuditAdministrator } from "@/modules/audit/auth";
import { auditBatchClients, requireBatchPermission } from "@/modules/audit/server/batch-access";

export async function GET(request: Request) {
  const member = await getAuditMember();
  try { await requireBatchPermission(member); } catch { return NextResponse.json({ error: "Sem acesso à visão dos colaboradores." }, { status: member ? 403 : 401 }); }
  if (!member || !await prisma.organizationMember.findFirst({ where: { id: member.id, active: true }, select: { id: true } })) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  const administrator = isAuditAdministrator(member.role);
  const members = await prisma.organizationMember.findMany({ where: auditAssigneeWhere(member), select: { userId: true, user: { select: { name: true, email: true } } }, orderBy: { user: { name: "asc" } } });
  const clients = !administrator ? (await auditBatchClients(member)).map(c => c.id) : [];
  const scope = { organizationId: member.organizationId, ...(!administrator ? { OR: [{ supervisorId: member.userId }, { clientId: { in: clients } }] } : {}) };
  const counts = await prisma.auditFinding.groupBy({ by: ["operatorId", "status"], where: { audit: scope, operatorId: { in: members.map(m => m.userId) }, status: { notIn: ["VALIDATED", "DISMISSED"] } }, _count: true });
  const operators = members.map(m => ({ id: m.userId, name: m.user.name || m.user.email, pending: counts.filter(c => c.operatorId === m.userId && c.status !== "PENDING_VALIDATION").reduce((n, c) => n + c._count, 0), validation: counts.filter(c => c.operatorId === m.userId && c.status === "PENDING_VALIDATION").reduce((n, c) => n + c._count, 0) }));
  const operatorId = new URL(request.url).searchParams.get("operatorId");
  if (operatorId && !operators.some(o => o.id === operatorId)) return NextResponse.json({ error: "Colaborador fora da equipe permitida." }, { status: 403 });
  const audits = operatorId ? await prisma.audit.findMany({ where: { ...scope, findings: { some: { operatorId } } }, orderBy: { createdAt: "desc" }, select: { id: true, referenceLabel: true, periodStart: true, periodEnd: true, supervisorId: true, client: { select: { id: true, name: true } }, supervisor: { select: { name: true, email: true } }, findings: { where: { operatorId }, select: { id: true, title: true, description: true, severity: true, status: true, category: true, ruleCode: true, source: true, flow: true, operatorId: true, supervisorNote: true, dueAt: true, evidence: true, interactions: { orderBy: { createdAt: "asc" }, select: { id: true, action: true, note: true, user: { select: { name: true, email: true } } } } } } } }) : [];
  const canEdit = (await getRolePermissions(member.organizationId, member.role)).AUDIT.canEdit;
  const canCompleteOthers = member.role === "MASTER" && canEdit;
  return NextResponse.json({ operators, audits:await attachDailyStatus(member.organizationId,audits.map(a=>({...a,canReview:canEdit&&(administrator||a.supervisorId===member.userId)}))), canCompleteOthers }, { headers: { "Cache-Control": "private, no-store" } });
}
