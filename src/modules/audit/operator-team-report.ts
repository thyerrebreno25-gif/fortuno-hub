export type AuditReportOperator = { id: string; name: string; team: string };
export type AuditOperatorReportItem = {
  id: string; operatorId: string; clientId: string; clientName: string; auditId: string;
  periodStart: string | null; periodEnd: string | null; title: string; description: string;
  orientation: string; status: string; dueAt: string | null; completionNote: string | null;
};
export type AuditOperatorTeamReport = {
  generatedAt: string; generatedBy: string; selectedTeam: string | null;
  operators: AuditReportOperator[]; items: AuditOperatorReportItem[];
};
export const AUDIT_REPORT_STATUSES = ["SENT", "IN_PROGRESS", "RETURNED", "PENDING_VALIDATION"] as const;
export const auditReportStatus = (status: string) => ({ SENT: "A fazer", IN_PROGRESS: "Em andamento", RETURNED: "Devolvido", PENDING_VALIDATION: "Aguardando gestor" }[status] || status);
