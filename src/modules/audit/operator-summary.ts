import { auditFindingSuggestion } from "./finding-suggestions";
export const OPERATOR_ACTIONABLE = ["SENT", "IN_PROGRESS", "RETURNED"];
export function shortAuditText(value: string, limit = 240) {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const end = clean.lastIndexOf(" ", limit);
  return clean.slice(0, end > 0 ? end : limit).replace(/[ ,;:]$/, "") + "…";
}
export function operatorSuggestion(finding: { title: string; description?: string; ruleCode?: string | null; evidence?: unknown }) {
  if (finding.ruleCode?.startsWith("CA_CLOSING_PENDING_")) return "Confira a baixa e o comprovante na data auditada. Se houve quitação depois, informe a data real; se continua aberto, registre a providência. Não pague nem cobre novamente sem conferir.";
  return shortAuditText(auditFindingSuggestion(finding), 300);
}
