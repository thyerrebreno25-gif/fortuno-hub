"use client";

import { useState } from "react";
import { Alert, Badge, Button, Group, Modal, Paper, Select, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCheck } from "@tabler/icons-react";

export type FollowupChecklistItem = {
  id: string; category: string; title: string; description?: string | null; mandatory: boolean;
  status: string; note?: string | null; reviewedById?: string | null; reviewedAt?: string | null; position: number;
};
type Decision = { item: FollowupChecklistItem; status: string; note: string; operatorId: string | null; dueAt: string };
type RelatedFinding = { ruleCode?: string | null; operatorId?: string | null; dueAt?: string | null; status: string };
const statusLabel = (value: string) => ({ PENDING: "Pendente", COMPLIANT: "Conforme", NON_COMPLIANT: "Não conforme", NOT_APPLICABLE: "Não se aplica" }[value] || value);

export function AuditFollowupChecklist({ items, findings, operators, onChanged }: {
  items: FollowupChecklistItem[]; findings: RelatedFinding[];
  operators: Array<{ id: string; name: string }>; onChanged: () => void | Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const categories = [...new Set([...items].sort((a, b) => a.position - b.position).map(item => item.category))];
  const reviewed = items.filter(item => item.status !== "PENDING").length;
  function open(item: FollowupChecklistItem) {
    const related = findings.find(f => f.ruleCode === `CHECKLIST:${item.id}`);
    setDecision({ item, status: item.status === "PENDING" ? "COMPLIANT" : item.status, note: item.note || "", operatorId: related?.operatorId || null, dueAt: related?.dueAt?.slice(0, 10) || "" });
  }
  async function save(item: FollowupChecklistItem, body: { status: string; note?: string; operatorId?: string | null; dueAt?: string }) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const response = await fetch(`/api/audit/checklist/${encodeURIComponent(item.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.error || "Não foi possível salvar o check.");
      setDecision(null);
      notifications.show({ color: body.status === "NON_COMPLIANT" ? "orange" : "green", title: body.status === "NON_COMPLIANT" ? "Correção encaminhada" : "Check salvo", message: body.status === "NON_COMPLIANT" ? "A orientação foi registrada e enviada ao responsável." : "A revisão do auditor foi registrada." });
      try { await onChanged(); } catch { notifications.show({ color: "yellow", message: "O check foi salvo. Atualize a lista para conferir o resultado." }); }
    } catch (error) { notifications.show({ color: "red", title: "Checklist", message: error instanceof Error ? error.message : "Não foi possível salvar o check." }); }
    finally { setBusyId(null); }
  }
  const reclassifies = decision && decision.status !== "NON_COMPLIANT" && findings.some(f => f.ruleCode === `CHECKLIST:${decision.item.id}` && !["VALIDATED", "DISMISSED"].includes(f.status));
  return <Paper withBorder radius="md" p="md"><Stack gap="md">
    <Group justify="space-between"><div><Text fw={700}>Checklist do auditor</Text><Text size="xs" c="dimmed">Marque os itens conferidos aqui mesmo. Para registrar uma ressalva, use Revisar.</Text></div><Badge variant="light" color={reviewed === items.length ? "teal" : "blue"}>{reviewed}/{items.length} revisados</Badge></Group>
    {!items.length && <Text size="sm" c="dimmed">Esta auditoria não possui itens de checklist cadastrados.</Text>}
    {categories.map(category => <Stack key={category} gap={0}><Text size="xs" fw={700} c="dimmed" mb="xs">{category}</Text>{items.filter(item => item.category === category).sort((a, b) => a.position - b.position).map(item => {
      const related = findings.find(f => f.ruleCode === `CHECKLIST:${item.id}`);
      return <div key={item.id} style={{ padding: "12px 0", borderTop: "1px solid var(--mantine-color-default-border)" }}><Group justify="space-between" align="flex-start">
        <div style={{ flex: "1 1 250px", minWidth: 0 }}><Text size="sm" fw={600}>{item.title}{item.mandatory && <Text component="span" size="xs" c="dimmed"> · obrigatório</Text>}</Text><Group gap="xs" mt={5}><Badge size="xs" variant="light" color={item.status === "COMPLIANT" ? "teal" : item.status === "NON_COMPLIANT" ? "orange" : "gray"}>{statusLabel(item.status)}</Badge>{related && <Text size="xs" c="dimmed">{["VALIDATED", "DISMISSED"].includes(related.status) ? "Correção revisada" : "Correção em andamento"}</Text>}</Group></div>
        <Group gap="xs">{item.status === "PENDING" && !related && <Button size="compact-xs" color="teal" variant="light" leftSection={<IconCheck size={14} />} loading={busyId === item.id} disabled={Boolean(busyId)} onClick={() => void save(item, { status: "COMPLIANT" })}>Conforme</Button>}<Button size="compact-xs" variant="subtle" disabled={Boolean(busyId)} onClick={() => open(item)}>{item.status === "PENDING" ? "Revisar" : "Editar revisão"}</Button></Group>
      </Group>{item.description && <details style={{ marginTop: 7 }}><summary style={{ fontSize: 12, color: "var(--mantine-color-dimmed)", cursor: "pointer" }}>Critério de conferência</summary><Text size="xs" mt={5}>{item.description}</Text></details>}{item.note && <Text size="xs" mt={7} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.note}</Text>}{item.reviewedAt && <Text size="xs" c="dimmed" mt={5}>Revisado em {new Date(item.reviewedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</Text>}</div>;
    })}</Stack>)}
    <Text size="xs" c="dimmed">Os checks são salvos na mesma auditoria, com identificação do auditor. O encerramento continua separado.</Text>
  </Stack><Modal opened={Boolean(decision)} onClose={() => { if (!busyId) setDecision(null); }} title="Revisar item do checklist" centered>
    {decision && <Stack><Text fw={700}>{decision.item.title}</Text>{decision.item.description && <Text size="sm" c="dimmed">{decision.item.description}</Text>}<Select label="Resultado da conferência" required allowDeselect={false} data={[{ value: "COMPLIANT", label: "Conforme" }, { value: "NON_COMPLIANT", label: "Não conforme — enviar para correção" }, { value: "NOT_APPLICABLE", label: "Não se aplica" }]} value={decision.status} onChange={status => setDecision(current => current && status ? { ...current, status } : current)} />
      {reclassifies && <Alert color="orange">Confirmar esta revisão encerrará o apontamento de correção associado a este item, preservando o histórico.</Alert>}
      <Textarea label={decision.status === "NON_COMPLIANT" ? "Orientação para a correção" : "Observação"} required={decision.status === "NON_COMPLIANT"} minRows={3} maxLength={10000} value={decision.note} onChange={event => { const note = event.currentTarget.value; setDecision(current => current ? { ...current, note } : null); }} />
      {decision.status === "NON_COMPLIANT" && <><Select label="Responsável pela correção" required searchable data={operators.map(o => ({ value: o.id, label: o.name }))} value={decision.operatorId} onChange={operatorId => setDecision(current => current ? { ...current, operatorId } : null)} /><TextInput label="Prazo da correção" type="date" required value={decision.dueAt} onChange={event => { const dueAt = event.currentTarget.value; setDecision(current => current ? { ...current, dueAt } : null); }} /></>}
      <Button loading={Boolean(busyId)} disabled={decision.status === "NON_COMPLIANT" && (!decision.note.trim() || !decision.operatorId || !decision.dueAt)} onClick={() => void save(decision.item, { status: decision.status, note: decision.note, operatorId: decision.operatorId, dueAt: decision.dueAt || undefined })}>{decision.status === "NON_COMPLIANT" ? "Salvar e enviar para correção" : "Salvar check"}</Button>
    </Stack>}
  </Modal></Paper>;
}
