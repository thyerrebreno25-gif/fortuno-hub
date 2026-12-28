"use client";

import { useState } from "react";
import { Alert, Button, Modal, Select, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconFileTypePdf } from "@tabler/icons-react";
import type { AuditOperatorTeamReport } from "./operator-team-report";

export function AuditTeamReportDownload() {
  const [opened, setOpened] = useState(false), [teams, setTeams] = useState<string[]>([]), [team, setTeam] = useState<string | null>(null);
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function open() {
    setOpened(true); setLoading(true); setError(""); setTeams([]); setTeam(null);
    try {
      const response = await fetch("/api/audit/operators/report", { cache: "no-store" }), body = await response.json();
      if (!response.ok) throw Error(body.error || "Não foi possível consultar as equipes.");
      setTeams(body.teams); setTeam(body.teams[0] || null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível consultar as equipes."); }
    finally { setLoading(false); }
  }
  async function download() {
    if (!team || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/audit/operators/report?" + new URLSearchParams({ team: team === "__ALL__" ? "" : team }), { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Não foi possível preparar o relatório.");
      const report = body.report as AuditOperatorTeamReport;
      const { createAuditOperatorTeamReportPdf } = await import("./operator-team-report-pdf");
      const name = (report.selectedTeam || "Todas-equipes").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-zA-Z0-9]+/g, "-");
      createAuditOperatorTeamReportPdf(report).save(`Fortuno-Auditoria-${name}-${report.generatedAt.slice(0, 10)}.pdf`);
      setOpened(false);
      notifications.show({ color: "green", title: "Relatório PDF gerado", message: "Relação por equipe e colaborador pronta para você compartilhar com o gestor." });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível gerar o PDF."); }
    finally { setBusy(false); }
  }
  return <><Button variant="light" size="compact-sm" leftSection={<IconFileTypePdf size={16} />} onClick={() => void open()}>Relatório por equipe · PDF</Button>
    <Modal opened={opened} onClose={() => { if (!busy) setOpened(false); }} title="Relação de ajustes por equipe" centered><Stack>
      <Text size="sm">PDF no padrão Fortuno Hub, com resumo por operador e a relação dos ajustes de cada cliente, incluindo período auditado, prazo, situação e orientação.</Text>
      <Select label="Equipe" placeholder={loading ? "Carregando equipes…" : "Selecione a equipe"} required searchable allowDeselect={false} disabled={loading || busy} data={teams.length ? [{ value: "__ALL__", label: "Todas as equipes permitidas" }, ...teams.map(value => ({ value, label: value }))] : []} value={team} onChange={setTeam} />
      <Text size="xs" c="dimmed">Inclui todas as pendências atuais da equipe, mesmo de períodos anteriores. O que está com o operador fica separado do que aguarda conferência do gestor.</Text>
      {error && <Alert color="red">{error}</Alert>}
      {!loading && !error && !teams.length && <Alert>Nenhuma equipe disponível no seu acesso.</Alert>}
      <Button loading={busy || loading} disabled={!team} onClick={() => void download()}>Gerar e baixar PDF</Button>
    </Stack></Modal>
  </>;
}
