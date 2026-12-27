"use client";
import { useState } from "react";
import { Alert, Button, Group, Modal, MultiSelect, Paper, Select, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { retiredAutomaticFinding } from "./statement-policy";

type Item = { id: string; title: string; status: string; ruleCode?: string | null; source?: string | null };
export function AuditBulkAssignment({ findings, operators, onChanged }: { findings: Item[]; operators: { id: string; name: string }[]; onChanged: () => void | Promise<void> }) {
  const [selected, setSelected] = useState<string[]>([]), [opened, setOpened] = useState(false), [operatorId, setOperatorId] = useState<string | null>(null), [note, setNote] = useState(""), [dueAt, setDueAt] = useState(""), [busy, setBusy] = useState(false);
  const eligible = findings.filter(f => !["VALIDATED", "DISMISSED"].includes(f.status) && !retiredAutomaticFinding(f));
  const ids = selected.filter(id => eligible.some(f => f.id === id));
  async function send() {
    setBusy(true);
    try {
      const response = await fetch("/api/audit/findings/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ASSIGN", findingIds: ids, operatorId, note, dueAt }) });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.error || "Não foi possível encaminhar os ajustes.");
      setOpened(false); setSelected([]); setNote("");
      notifications.show({ color: "green", title: "Ajustes encaminhados", message: `${payload.count} ajuste(s) atualizado(s). O histórico anterior foi preservado.` });
      await onChanged();
    } catch (error) { notifications.show({ color: "red", title: "Auditoria", message: error instanceof Error ? error.message : "Falha no envio." }); }
    finally { setBusy(false); }
  }
  if (!eligible.length) return null;
  return <Paper withBorder p="sm" radius="md"><Stack gap="xs">
    <Group justify="space-between"><Text size="sm" fw={700}>Envio e transferência em lote</Text><Group gap="xs"><Button size="compact-xs" variant="subtle" onClick={() => setSelected(eligible.slice(0, 500).map(f => f.id))}>Selecionar todos{eligible.length > 500 ? " (até 500)" : ""}</Button><Button size="compact-xs" variant="subtle" onClick={() => setSelected([])}>Limpar</Button></Group></Group>
    <MultiSelect searchable clearable label={`Ajustes para encaminhar · ${ids.length} selecionado(s)`} placeholder="Selecione os ajustes ou use Selecionar todos" data={eligible.map((f, i) => ({ value: f.id, label: `${i + 1}. ${f.title}` }))} value={ids} onChange={setSelected} maxValues={500} maxDropdownHeight={220} styles={{ input: { maxHeight: 110, overflowY: "auto" } }} />
    <Group justify="space-between"><Text size="xs" c="dimmed">Encerrados ficam preservados. Itens em conferência continuam em conferência após a transferência.</Text><Button size="xs" disabled={!ids.length} onClick={() => setOpened(true)}>Enviar / transferir {ids.length || ""} ajuste(s)</Button></Group>
  </Stack><Modal opened={opened} onClose={() => { if (!busy) setOpened(false); }} title="Encaminhar ajustes selecionados" centered><Stack>
    <Alert color="blue">{ids.length} ajuste(s) receberão o responsável, prazo e orientação abaixo. Confira a seleção antes de confirmar.</Alert>
    <Select label="Responsável · operador ou supervisor" searchable data={operators.map(o => ({ value: o.id, label: o.name }))} value={operatorId} onChange={setOperatorId} required />
    <TextInput label="Prazo" type="date" required value={dueAt} onChange={e => setDueAt(e.currentTarget.value)} />
    <Textarea label="Orientação / motivo da transferência" required minRows={3} maxLength={10000} value={note} onChange={e => setNote(e.currentTarget.value)} />
    <Button loading={busy} disabled={!ids.length || !operatorId || !dueAt || !note.trim()} onClick={() => void send()}>Confirmar encaminhamento</Button>
  </Stack></Modal></Paper>;
}
