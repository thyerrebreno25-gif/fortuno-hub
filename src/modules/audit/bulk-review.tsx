"use client";

import { useState } from "react";
import { Alert, Badge, Button, Checkbox, Group, Modal, Paper, ScrollArea, Stack, Text, Textarea } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { retiredAutomaticFinding } from "./statement-policy";

type ReviewFinding = {
  id: string; title: string; status: string; ruleCode?: string | null; source?: string | null;
  operator?: { name?: string | null; email?: string | null } | null;
  interactions?: Array<{ action: string; note?: string | null; user?: { name?: string | null; email?: string | null } | null }>;
};

export function AuditBulkReview({ findings, onChanged }: { findings: ReviewFinding[]; onChanged: () => void | Promise<void> }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [decision, setDecision] = useState<{ action: "VALIDATE" | "RETURN"; ids: string[]; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const eligible = findings.filter(f => f.status === "PENDING_VALIDATION" && !retiredAutomaticFinding(f));
  const ids = selected.filter(id => eligible.some(f => f.id === id));
  function toggle(id: string, checked: boolean) {
    setSelected(current => checked ? [...new Set([...current, id])].slice(0, 500) : current.filter(value => value !== id));
  }
  async function confirm() {
    if (!decision || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/audit/findings/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: decision.action, findingIds: decision.ids, note: decision.note }) });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Não foi possível conferir os ajustes.");
      const action = decision.action;
      setSelected(current => current.filter(id => !decision.ids.includes(id)));
      setDecision(null);
      notifications.show({ color: action === "VALIDATE" ? "green" : "orange", title: action === "VALIDATE" ? "Ajustes validados" : "Ajustes devolvidos", message: `${body.count} ajuste(s) atualizado(s). A conferência ficou registrada em cada histórico.` });
      try { await onChanged(); } catch { notifications.show({ color: "yellow", message: "A conferência foi salva. Atualize a lista para visualizar o resultado." }); }
    } catch (error) {
      notifications.show({ color: "red", title: "Conferência", message: error instanceof Error ? error.message : "Não foi possível salvar a conferência." });
    } finally { setBusy(false); }
  }
  if (!eligible.length) return null;
  return <Paper withBorder p="md" radius="md"><Stack gap="sm">
    <Group justify="space-between"><div><Text size="sm" fw={700}>Conferência em lote</Text><Text size="xs" c="dimmed">Confira as respostas e selecione somente os ajustes que deseja validar ou devolver.</Text></div><Badge color="yellow" variant="light">{eligible.length} aguardando check</Badge></Group>
    <Group justify="space-between"><Checkbox label={`Selecionar todos${eligible.length > 500 ? " (até 500)" : ""}`} checked={ids.length === Math.min(eligible.length, 500)} indeterminate={ids.length > 0 && ids.length < Math.min(eligible.length, 500)} onChange={event => setSelected(event.currentTarget.checked ? eligible.slice(0, 500).map(f => f.id) : [])} /><Button size="compact-xs" variant="subtle" onClick={() => setSelected([])}>Limpar seleção</Button></Group>
    <ScrollArea.Autosize mah={340} type="auto" offsetScrollbars><Stack gap={0}>
      {eligible.map(f => {
        const reply = f.interactions?.filter(item => item.action === "COMPLETE").at(-1);
        return <div key={f.id} style={{ padding: "12px 0", borderTop: "1px solid var(--mantine-color-default-border)" }}><Checkbox label={f.title} checked={ids.includes(f.id)} disabled={!ids.includes(f.id) && ids.length >= 500} onChange={event => toggle(f.id, event.currentTarget.checked)} styles={{ label: { fontWeight: 600, fontSize: 13 } }} />
          <Text size="xs" c="dimmed" mt={5} ml={30}>{reply?.user?.name || reply?.user?.email || f.operator?.name || f.operator?.email || "Responsável"}</Text>
          <Text size="sm" mt={4} ml={30} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{reply?.note || "Sem observação de conclusão registrada."}</Text>
        </div>;
      })}
    </Stack></ScrollArea.Autosize>
    <Group justify="space-between"><Text size="xs" c="dimmed">{ids.length} selecionado(s) · A auditoria ainda exige finalização do gestor.</Text><Group gap="xs"><Button size="xs" color="orange" variant="light" disabled={!ids.length} onClick={() => setDecision({ action: "RETURN", ids: [...ids], note: "" })}>Devolver selecionados</Button><Button size="xs" color="green" disabled={!ids.length} onClick={() => setDecision({ action: "VALIDATE", ids: [...ids], note: "" })}>Validar selecionados</Button></Group></Group>
  </Stack><Modal opened={Boolean(decision)} onClose={() => { if (!busy) setDecision(null); }} centered title={decision?.action === "VALIDATE" ? "Validar ajustes selecionados" : "Devolver ajustes selecionados"}>
    {decision && <Stack><Alert color={decision.action === "VALIDATE" ? "blue" : "orange"}>{decision.ids.length} ajuste(s). {decision.action === "VALIDATE" ? "Confirme somente após conferir as respostas dos responsáveis." : "O motivo abaixo será registrado em todos os selecionados, que voltarão à lista de ação dos responsáveis."}</Alert>
      <Textarea label={decision.action === "RETURN" ? "Motivo da devolução" : "Observação da conferência (opcional)"} required={decision.action === "RETURN"} minRows={4} maxLength={10000} value={decision.note} onChange={event => { const note = event.currentTarget.value; setDecision(current => current ? { ...current, note } : null); }} />
      <Button color={decision.action === "VALIDATE" ? "green" : "orange"} loading={busy} disabled={decision.action === "RETURN" && !decision.note.trim()} onClick={() => void confirm()}>{decision.action === "VALIDATE" ? "Confirmar validação em lote" : "Confirmar devolução em lote"}</Button>
    </Stack>}
  </Modal></Paper>;
}
