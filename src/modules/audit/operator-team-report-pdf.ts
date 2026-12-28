import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { reportWordmark } from "@/modules/meetings/report-brand";
import { auditReportStatus, type AuditOperatorTeamReport } from "./operator-team-report";

const clean = (value: string) => value.normalize("NFC").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\p{Extended_Pictographic}/gu, "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const day = (value: string | null) => value ? value.slice(0, 10).split("-").reverse().join("/") : "Sem período";
export function createAuditOperatorTeamReportPdf(report: AuditOperatorTeamReport) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const left = 16, width = 210, height = 297, usable = 178;
  const generated = new Date(report.generatedAt);
  doc.setProperties({ title: "Relação de ajustes de auditoria por equipe | Fortuno Hub", author: "Fortuno", creator: "Fortuno Hub" });
  doc.setCreationDate(generated);
  const header = () => {
    doc.saveGraphicsState(); doc.setFillColor(15, 39, 70); doc.rect(0, 0, width, 28, "F");
    doc.addImage(reportWordmark, "PNG", left, 7, 49, 9.6, "fortuno-report-wordmark");
    doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("AJUSTES DE AUDITORIA", width - left, 12, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(generated.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) + " | Brasília", width - left, 19, { align: "right" }); doc.restoreGraphicsState();
  };
  let y = 40, currentContext = "";
  const continuationContexts = new Map<number, string>();
  function ensure(space: number) { if (y + space > 272) { doc.addPage(); header(); y = 42; if (currentContext) continuationContexts.set(doc.getCurrentPageInfo().pageNumber, currentContext); } }
  function text(value: string, size = 9, bold = false, muted = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size);
    const lines = doc.splitTextToSize(clean(value), usable) as string[];
    for (const line of lines) { ensure(size * .5); doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); if (muted) doc.setTextColor(103, 119, 138); else doc.setTextColor(32, 50, 73); doc.text(line, left, y); y += size * .5; }
    y += 2;
  }
  function table(head: string[], rows: string[][], widths: number[], context?: string) {
    ensure(30);
    autoTable(doc, { startY: y, head: [head], body: rows, margin: { left, right: left, top: 45, bottom: 22 },
      styles: { font: "helvetica", fontSize: 8.5, cellPadding: 3, overflow: "linebreak", textColor: [32, 50, 73], lineWidth: 0 },
      headStyles: { fillColor: [228, 237, 247], textColor: [31, 61, 95], fontStyle: "bold", fontSize: 8 }, alternateRowStyles: { fillColor: [246, 249, 252] },
      columnStyles: Object.fromEntries(widths.map((cellWidth, i) => [i, { cellWidth }])), rowPageBreak: "avoid",
      didDrawPage: data => { header(); if (context && data.pageNumber > 1) continuationContexts.set(doc.getCurrentPageInfo().pageNumber, context); },
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }
  header(); text("Relação de ajustes por equipe", 18, true); text(report.selectedTeam || "Todas as equipes permitidas", 12, true);
  text("Gerado por " + report.generatedBy, 8, false, true);
  text("Posição atual dos ajustes. Itens aguardando o gestor aparecem separados das ações que ainda estão com os operadores. Ajustes validados, descartados e auditorias de teste não entram nesta relação.", 9, false, true);
  const pending = report.items.filter(i => i.status !== "PENDING_VALIDATION").length;
  const validation = report.items.length - pending;
  text(`${pending} com operadores | ${validation} aguardando gestor | ${report.operators.length} colaboradores | ${new Set(report.items.map(i => i.clientId)).size} clientes`, 10, true);
  text("Resumo por colaborador", 12, true);
  table(["Equipe / colaborador", "A fazer", "Com gestor", "Vencidos*"], report.operators.map(p => {
    const rows = report.items.filter(i => i.operatorId === p.id);
    return [clean(p.team + "\n" + p.name), String(rows.filter(i => i.status !== "PENDING_VALIDATION").length), String(rows.filter(i => i.status === "PENDING_VALIDATION").length), String(rows.filter(i => i.status !== "PENDING_VALIDATION" && i.dueAt && Date.parse(i.dueAt) < generated.getTime()).length)];
  }), [94, 28, 28, 28]);
  text("* Vencidos considera somente ajustes ainda com o operador, na data e hora de geração. Aguardando gestor não é pendência de execução do operador.", 8, false, true);
  const teams = [...new Set(report.operators.map(p => p.team))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  for (const team of teams) {
    doc.addPage(); header(); y = 40; text(team, 16, true);
    for (const person of report.operators.filter(p => p.team === team)) {
      currentContext = team + " | " + person.name;
      const rows = report.items.filter(i => i.operatorId === person.id);
      ensure(35); text(person.name, 13, true);
      text(`${rows.filter(i => i.status !== "PENDING_VALIDATION").length} com operador | ${rows.filter(i => i.status === "PENDING_VALIDATION").length} aguardando gestor`, 8, false, true);
      if (!rows.length) { text("Nenhum ajuste pendente neste recorte.", 9, false, true); continue; }
      const clients = [...new Map(rows.map(i => [i.clientId, i.clientName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
      for (const [clientId, clientName] of clients) {
        ensure(40); text(clientName, 11, true);
        table(["Ajuste e orientação", "Prazo", "Situação"], rows.filter(i => i.clientId === clientId).map((item, index) => [
          clean(`${index + 1}. ${item.title}\nPeríodo: ${day(item.periodStart)} a ${day(item.periodEnd)}\nConferir: ${item.description}\nOrientação: ${item.orientation}${item.completionNote ? "\nResposta do responsável: " + item.completionNote : ""}`),
          item.dueAt ? new Date(item.dueAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Sem prazo", auditReportStatus(item.status),
        ]), [126, 24, 28], person.name + " | " + clientName);
      }
    }
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) { doc.setPage(page); header(); const context = continuationContexts.get(page); if (context) { doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(32, 50, 73); doc.text((doc.splitTextToSize(clean(context), usable) as string[]).slice(0, 2), left, 34); } doc.setDrawColor(217, 226, 237); doc.line(left, height - 15, width - left, height - 15); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(103, 119, 138); doc.text("Fortuno Hub | Auditoria | Uso interno da gestão", left, height - 10); doc.text(`Página ${page} de ${pages}`, width - left, height - 10, { align: "right" }); }
  return doc;
}
