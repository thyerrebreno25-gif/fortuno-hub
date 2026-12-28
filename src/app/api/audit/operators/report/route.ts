import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { getAuditMember, isAuditAdministrator } from "@/modules/audit/auth";
import { requireBatchPermission, auditBatchClients } from "@/modules/audit/server/batch-access";
import { auditAssigneeWhere } from "@/modules/audit/server/assignees";
import { getRolePermissions } from "@/modules/permissions/permissions";
import { reportSquadAssignments, SHARED_REPORT_SQUAD } from "@/modules/management/report-squads";
import { retiredAutomaticFinding } from "@/modules/audit/statement-policy";
import { operatorSuggestion } from "@/modules/audit/operator-summary";
import { AUDIT_REPORT_STATUSES, type AuditOperatorTeamReport } from "@/modules/audit/operator-team-report";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const member = await getAuditMember();
  try { await requireBatchPermission(member); } catch { return NextResponse.json({ error: "Sem acesso ao relatório dos colaboradores." }, { status: member ? 403 : 401, headers }); }
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401, headers });
  const permissions = await getRolePermissions(member.organizationId, member.role);
  if (!permissions.AUDIT.canExport) return NextResponse.json({ error: "Seu perfil não permite exportar relatórios de auditoria." }, { status: 403, headers });
  const administrator = isAuditAdministrator(member.role);
  const people = await prisma.organizationMember.findMany({ where: auditAssigneeWhere(member), select: { userId: true, user: { select: { name: true, email: true } }, teamLeader: { select: { userId: true } } }, orderBy: { user: { name: "asc" } } });
  const clients = administrator ? await prisma.client.findMany({ where: { organizationId: member.organizationId, active: true }, select: { id: true, notionSquad: true, serviceSquad: true, operationLeaderId: true, payableResponsibleId: true, receivableResponsibleId: true, generalResponsibleId: true } }) : await auditBatchClients(member);
  const squads = reportSquadAssignments(people.map(p => ({ userId: p.userId, leaderId: p.teamLeader?.userId || null })), clients);
  const operators = people.map(p => ({ id: p.userId, name: p.user.name || p.user.email, team: squads.get(p.userId) || SHARED_REPORT_SQUAD }));
  const teams = [...new Set(operators.map(p => p.team))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const params = new URL(request.url).searchParams;
  if (!params.has("team")) return NextResponse.json({ teams }, { headers });
  const team = params.get("team") || null;
  if (team && !teams.includes(team)) return NextResponse.json({ error: "Equipe fora do acesso permitido." }, { status: 403, headers });
  const selected = operators.filter(p => !team || p.team === team);
  const auditScope: Prisma.AuditWhereInput = { organizationId: member.organizationId, status: { not: "COMPLETED" }, ...(!administrator ? { OR: [{ supervisorId: member.userId }, { clientId: { in: clients.map(c => c.id) } }] } : {}) };
  // Read the test marker once per audit, rather than duplicating a potentially large analysis for each adjustment.
  const audits = await prisma.audit.findMany({ where: { ...auditScope, findings: { some: { operatorId: { in: selected.map(p => p.id) }, status: { in: [...AUDIT_REPORT_STATUSES] } } } }, select: { id: true, summary: true } });
  const realAudits = audits.filter(a => !(a.summary as { batch?: { testMode?: boolean } } | null)?.batch?.testMode).map(a => a.id);
  const findings = await prisma.auditFinding.findMany({
    where: { auditId: { in: realAudits }, operatorId: { in: selected.map(p => p.id) }, status: { in: [...AUDIT_REPORT_STATUSES] }, audit: auditScope },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    select: { id: true, operatorId: true, title: true, description: true, supervisorNote: true, status: true, dueAt: true, source: true, ruleCode: true, evidence: true,
      audit: { select: { id: true, periodStart: true, periodEnd: true, client: { select: { id: true, name: true } } } },
      interactions: { where: { action: "COMPLETE" }, orderBy: { createdAt: "desc" }, take: 1, select: { note: true } },
    },
  });
  const report: AuditOperatorTeamReport = {
    generatedAt: new Date().toISOString(), generatedBy: member.user.name || member.user.email, selectedTeam: team, operators: selected,
    items: findings.filter(f => !retiredAutomaticFinding(f)).map(f => ({
      id: f.id, operatorId: f.operatorId!, clientId: f.audit.client.id, clientName: f.audit.client.name, auditId: f.audit.id,
      periodStart: f.audit.periodStart?.toISOString().slice(0, 10) || null, periodEnd: f.audit.periodEnd?.toISOString().slice(0, 10) || null,
      title: f.title, description: f.description, orientation: f.supervisorNote || operatorSuggestion(f), status: f.status, dueAt: f.dueAt?.toISOString() || null,
      completionNote: f.status === "PENDING_VALIDATION" ? f.interactions[0]?.note || null : null,
    })),
  };
  return NextResponse.json({ report }, { headers });
}
