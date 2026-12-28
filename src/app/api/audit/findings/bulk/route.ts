import {auditAssigneeWhere} from "@/modules/audit/server/assignees";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRolePermissions } from "@/modules/permissions/permissions";
import { canSuperviseAudit, getAuditMember, isAuditAdministrator } from "@/modules/audit/auth";
import { retiredAutomaticFinding } from "@/modules/audit/statement-policy";
import { AuditConflict, lockAudit } from "@/modules/audit/server/workflow";
import { auditBatchClients } from "@/modules/audit/server/batch-access";

export async function POST(request: Request) {
  const member = await getAuditMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  const active = await prisma.organizationMember.findFirst({ where: { id: member.id, active: true }, select: { id: true } });
  const permissions = await getRolePermissions(member.organizationId, member.role);
  if (!active || !permissions.AUDIT.canView || !permissions.AUDIT.canEdit) return NextResponse.json({ error: "Sem permissão para alterar auditorias." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.findingIds) ? [...new Set(body.findingIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0))] as string[] : [];
  const action = body?.action;
  const reviewing = action === "VALIDATE" || action === "RETURN";
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  if (!ids.length || ids.length > 500 || !["ASSIGN", "COMPLETE", "VALIDATE", "RETURN"].includes(action) || (action !== "VALIDATE" && !note) || note.length > 10000) return NextResponse.json({ error: "Selecione de 1 a 500 ajustes. A observação deve ter até 10.000 caracteres e é obrigatória para devolver, concluir ou encaminhar." }, { status: 400 });
  const administrator = isAuditAdministrator(member.role);
  const supervisor = canSuperviseAudit(member.role, member.isTeamLeader);
  if (action === "ASSIGN" && !supervisor) return NextResponse.json({ error: "Somente a gestão pode enviar ou transferir ajustes." }, { status: 403 });
  if (reviewing && !supervisor) return NextResponse.json({ error: "Somente a gestão pode conferir os ajustes devolvidos." }, { status: 403 });
  const operatorId = typeof body.operatorId === "string" ? body.operatorId : "";
  const dueAt = typeof body.dueAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dueAt) ? new Date(`${body.dueAt}T23:59:59-03:00`) : null;
  if (action === "ASSIGN" && (!operatorId || !dueAt || Number.isNaN(dueAt.getTime()))) return NextResponse.json({ error: "Selecione o operador e um prazo válido." }, { status: 400 });
  const clients = action === "ASSIGN" && !administrator ? (await auditBatchClients(member)).map(c => c.id) : [];
  try {
    await prisma.$transaction(async tx => {
      if (action === "ASSIGN") {
        const destination = await tx.organizationMember.findFirst({ where: {...auditAssigneeWhere(member),userId:operatorId}, select: { userId: true } });
        if (!destination) throw new AuditConflict("O destino deve ser um operador ou supervisor ativo da equipe permitida.");
      }
      const scoped = { id: { in: ids }, audit: { organizationId: member.organizationId, ...(reviewing && !administrator ? { supervisorId: member.userId } : action === "ASSIGN" && !administrator ? { OR: [{ supervisorId: member.userId }, { clientId: { in: clients } }] } : {}) }, ...(action === "COMPLETE" && member.role !== "MASTER" ? { operatorId: member.userId } : {}) };
      const initial = await tx.auditFinding.findMany({ where: scoped, select: { auditId: true } });
      if (initial.length !== ids.length) throw new AuditConflict("Algum ajuste não está disponível para você. Atualize a tela.");
      const auditIds = [...new Set(initial.map(f => f.auditId))].sort();
      for (const id of auditIds) await lockAudit(tx, id, member.organizationId);
      const audits = await tx.audit.findMany({ where: { id: { in: auditIds } }, select: { summary: true } });
      if (audits.some(a => (a.summary as { batch?: { testMode?: boolean } } | null)?.batch?.testMode)) throw new AuditConflict("Auditorias de teste não podem alterar correções reais.");
      // Re-read after locking: an assignment or completion may have changed while waiting.
      const findings = await tx.auditFinding.findMany({ where: scoped });
      if (findings.length !== ids.length) throw new AuditConflict("A atribuição dos ajustes mudou. Atualize a tela.");
      for (const finding of findings) {
        if (retiredAutomaticFinding(finding) || ["VALIDATED", "DISMISSED"].includes(finding.status)) throw new AuditConflict("A seleção contém ajustes encerrados ou de critérios anteriores. Atualize a seleção.");
        if (action === "COMPLETE" && !["SENT", "IN_PROGRESS", "RETURNED"].includes(finding.status)) throw new AuditConflict("Algum ajuste já foi enviado para conferência. Atualize a seleção.");
        if (reviewing && finding.status !== "PENDING_VALIDATION") throw new AuditConflict("Somente ajustes aguardando conferência podem ser validados ou devolvidos. Atualize a seleção.");
      }
      const now = new Date();
      if (action === "COMPLETE") await tx.auditFinding.updateMany({ where: { id: { in: ids } }, data: { status: "PENDING_VALIDATION", completedAt: now } });
      else if (action === "VALIDATE") await tx.auditFinding.updateMany({ where: { id: { in: ids } }, data: { status: "VALIDATED", validatedAt: now } });
      else if (action === "RETURN") await tx.auditFinding.updateMany({ where: { id: { in: ids } }, data: { status: "RETURNED", validatedAt: null } });
      else {
        await tx.auditFinding.updateMany({ where: { id: { in: ids }, status: "PENDING_VALIDATION" }, data: { operatorId, supervisorNote: note, dueAt, sentAt: now } });
        await tx.auditFinding.updateMany({ where: { id: { in: ids }, status: { not: "PENDING_VALIDATION" } }, data: { operatorId, supervisorNote: note, dueAt, sentAt: now, status: "SENT", completedAt: null, validatedAt: null } });
      }
      await tx.auditInteraction.createMany({ data: findings.map(finding => ({ findingId: finding.id, userId: member.userId, action: action === "ASSIGN" && finding.operatorId && finding.operatorId !== operatorId ? "TRANSFER" : action, note, metadata: { bulk: true, previousOperatorId: finding.operatorId, ...(action === "COMPLETE" && member.role === "MASTER" && finding.operatorId !== member.userId ? { completedByMaster: true } : {}), ...(action === "ASSIGN" ? { operatorId } : {}) } })) });
      for (const auditId of auditIds) {
        const [operator, validation] = await Promise.all([tx.auditFinding.count({ where: { auditId, status: { in: ["SENT", "IN_PROGRESS", "RETURNED"] } } }), tx.auditFinding.count({ where: { auditId, status: "PENDING_VALIDATION" } })]);
        await tx.audit.update({ where: { id: auditId }, data: { status: validation ? "PENDING_VALIDATION" : operator ? "SENT_TO_CORRECTION" : "IN_REVIEW", completedAt: null } });
      }
    }, { timeout: 30000 });
    return NextResponse.json({ count: ids.length });
  } catch (error) {
    if (error instanceof AuditConflict) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
