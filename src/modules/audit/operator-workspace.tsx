"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Accordion,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {retiredAutomaticFinding} from "@/modules/audit/statement-policy";
import {operatorClientGroups} from "@/modules/audit/operator-groups";
import { IconRefresh } from "@tabler/icons-react";

type Interaction = { id: string; action: string; note?: string | null; user?: { name?: string | null; email?: string | null } | null };
type Finding = {
  id: string; title: string; description: string; severity: string; status: string;
  category?: string | null; ruleCode?:string|null; source?: string | null; flow?: string | null; operatorId?: string | null;
  supervisorNote?: string | null; dueAt?: string | null; interactions?: Interaction[];
};
export type OperatorAudit = {
  id: string; referenceLabel?: string | null; periodStart?: string | null; periodEnd?: string | null;
  client: { id: string; name: string }; supervisor?: { name?: string | null; email?: string | null } | null;
  findings: Finding[];
};
type Audit = OperatorAudit;
type Bootstrap = { currentUser: { id: string; role: string; name?: string | null; email: string } };
const CLOSED = new Set(["VALIDATED", "DISMISSED"]);

function label(value: string) {
  return ({ SENT: "Enviado", IN_PROGRESS: "Em andamento", PENDING_VALIDATION: "Aguardando check do líder", VALIDATED: "Validado", RETURNED: "Devolvido", DISMISSED: "Descartado", ASSIGN: "Encaminhado", TRANSFER: "Transferido", START: "Correção iniciada", COMPLETE: "Enviado para validação" } as Record<string, string>)[value] || value;
}
function color(value: string) {
  if (value === "VALIDATED") return "green";
  if (value === "PENDING_VALIDATION") return "yellow";
  if (value === "RETURNED") return "red";
  if (["SENT", "IN_PROGRESS"].includes(value)) return "blue";
  return "gray";
}
function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR");
}
function overdue(finding: Finding) {
  if (!finding.dueAt || CLOSED.has(finding.status)) return false;
  const due = new Date(finding.dueAt);
  return !Number.isNaN(due.getTime()) && due.getTime() < Date.now();
}

async function fetchOperatorAudits(signal?:AbortSignal){
 const [b,a]=await Promise.all([fetch("/api/audit/bootstrap",{cache:"no-store",signal}),fetch("/api/audit",{cache:"no-store",signal})]);
 const bp:Bootstrap&{error?:string}=await b.json(),ap=await a.json();
 if(!b.ok)throw Error(bp.error||"Não foi possível carregar o usuário.");
 if(!a.ok)throw Error(ap.error||"Não foi possível carregar as auditorias.");
 return (ap.audits||[]).map((audit:Audit)=>({...audit,findings:audit.findings.filter(f=>f.operatorId===bp.currentUser.id)})).filter((audit:Audit)=>audit.findings.length>0) as Audit[];
}
export default function OperatorAuditWorkspace({previewAudits,operatorName}:{previewAudits?:Audit[];operatorName?:string}={}) {
  const [audits, setAudits] = useState<Audit[]>(previewAudits||[]);
  const [loading, setLoading] = useState(!previewAudits);
  const [modal, setModal] = useState<{ ids: string[]; client: string; note: string } | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [sending,setSending] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setAudits(await fetchOperatorAudits());
    } catch (error) {
      notifications.show({ color: "red", title: "Minhas Auditorias", message: error instanceof Error ? error.message : "Erro inesperado." });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if(previewAudits)return;
    const controller=new AbortController();
    void fetchOperatorAudits(controller.signal).then(value=>{if(!controller.signal.aborted)setAudits(value);}).catch(error=>{if(!controller.signal.aborted)notifications.show({color:"red",title:"Minhas Auditorias",message:error instanceof Error?error.message:"Erro inesperado."});}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  }, [previewAudits]);

  async function complete(ids: string[], note: string) {
    if(previewAudits)return;
    const response = await fetch("/api/audit/findings/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "COMPLETE", findingIds: ids, note: note.trim() }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Não foi possível atualizar a correção.");
    setDone(current=>current.filter(id=>!ids.includes(id)));
    notifications.show({ color: "green", title: "Enviado para o líder", message: `${payload.count} correção(ões) enviada(s) para conferência.` });
    await load();
  }

  const summary = useMemo(() => {
    const findings = audits.flatMap((a) => a.findings);
    return {
      pending: findings.filter((f) => !CLOSED.has(f.status)).length,
      newItems: findings.filter((f) => f.status === "SENT").length,
      progress: findings.filter((f) => ["IN_PROGRESS", "RETURNED"].includes(f.status)).length,
      validation: findings.filter((f) => f.status === "PENDING_VALIDATION").length,
      overdue: findings.filter(overdue).length,
    };
  }, [audits]);

  const clients=useMemo(()=>operatorClientGroups(audits),[audits]);
  return (
    <Stack gap="xl">
      <Group justify="space-between" align="flex-start">
        <div>
          <Text size="xs" fw={800} c="blue" tt="uppercase" lts={1}>Auditoria • {operatorName ? "Visão da gestão" : "Operador"}</Text>
          <Title order={2}>{operatorName ? `Correções de ${operatorName}` : "Minhas Auditorias"}</Title>
        </div>
        {!previewAudits && <Button variant="default" leftSection={<IconRefresh size={16} />} loading={loading} onClick={() => void load()}>Atualizar</Button>}
      </Group>

      <SimpleGrid cols={{ base: 2, md: 5 }}>
        <Metric label="Pendentes" value={summary.pending} />
        <Metric label="Novos" value={summary.newItems} />
        <Metric label="Em andamento" value={summary.progress} />
        <Metric label="Em validação" value={summary.validation} />
        <Metric label="Atrasados" value={summary.overdue} />
      </SimpleGrid>

      {!loading && audits.length === 0 ? <Alert color="green">{operatorName ? "Este colaborador não possui apontamentos atribuídos no seu escopo de gestão." : "Você não possui apontamentos de auditoria atribuídos."}</Alert> : (
        <SimpleGrid cols={{base:1,md:2,xl:3}} spacing="md" style={{alignItems:"start"}}>
          {clients.map((clientGroup) => {
            const audit={...clientGroup.audits[0],id:clientGroup.client.id,findings:clientGroup.findings};
            const open = audit.findings.filter((f) => !CLOSED.has(f.status));
            const resolved = audit.findings.length - open.length;
            const progress = audit.findings.length ? Math.round((resolved / audit.findings.length) * 100) : 100;
            const actionable = audit.findings.filter(f=>["SENT","RETURNED","IN_PROGRESS"].includes(f.status)&&!retiredAutomaticFinding(f));
            const marked = actionable.filter(f=>done.includes(f.id)).map(f=>f.id);
            return <Paper key={audit.id} withBorder radius="lg" style={{overflow:"hidden",borderTop:"4px solid var(--mantine-primary-color-filled)",boxShadow:"0 3px 12px rgba(0,0,0,.04)"}}><Accordion variant="default"><Accordion.Item value={audit.id}>
              <Accordion.Control>
                <Stack gap={8} pr="md">
                  <Group justify="space-between"><div><Text fw={800}>{audit.client.name}</Text><Text size="xs" c="dimmed">{audit.referenceLabel || `${formatDate(audit.periodStart)} → ${formatDate(audit.periodEnd)}`} • Líder: {audit.supervisor?.name || audit.supervisor?.email || "—"}</Text></div><Badge>{open.length} pendente{open.length === 1 ? "" : "s"}</Badge></Group>
                  <Progress value={progress} radius="xl" />
                </Stack>
              </Accordion.Control>
              <Accordion.Panel>
                <Text size="xs" c="dimmed" mb="sm">{audit.findings.length} ajuste(s) · {clientGroup.audits.length} auditoria(s) deste cliente</Text>
                {!previewAudits && actionable.length>0 && <Paper withBorder p="sm" mb="md" radius="md"><Stack gap="xs"><Text size="sm">Marque cada correção como Feito e envie a observação junto com os itens selecionados.</Text><Group><Button size="compact-xs" variant="subtle" onClick={()=>setDone(current=>[...new Set([...current,...actionable.slice(0,500).map(f=>f.id)])])}>Marcar todos como feitos (até 500)</Button><Button size="xs" color="green" disabled={!marked.length||sending} onClick={()=>setModal({ids:marked.slice(0,500),client:audit.client.name,note:""})}>Observação e enviar {marked.length?`(${Math.min(marked.length,500)})`:""}</Button></Group></Stack></Paper>}
                <Stack gap="sm" style={{maxHeight:540,overflowY:"auto"}}>
                  {audit.findings.map((finding) => <Paper key={finding.id} withBorder radius="md" p="md">
                    <Group gap="xs">{finding.flow === "PAYABLE" && <Badge color="orange" variant="dot">Contas a Pagar</Badge>}{finding.flow === "RECEIVABLE" && <Badge color="green" variant="dot">Contas a Receber</Badge>}<Badge color={finding.severity === "CRITICAL" ? "red" : finding.severity === "WARNING" ? "orange" : "blue"}>{finding.severity}</Badge><Badge color={color(finding.status)} variant="outline">{label(finding.status)}</Badge>{finding.source === "SUPERVISOR_CHECKLIST" && <Badge color="violet">Checklist</Badge>}{overdue(finding) && <Badge color="red">Atrasado</Badge>}</Group>
                    <Text fw={700} mt="xs">{finding.title}</Text><Text size="xs" c="dimmed">Auditoria: {clientGroup.audits.find(a=>a.findings.some(f=>f.id===finding.id))?.referenceLabel || clientGroup.audits.filter(a=>a.findings.some(f=>f.id===finding.id)).map(a=>`${formatDate(a.periodStart)} a ${formatDate(a.periodEnd)}`).join("")}</Text><Text size="sm" c="dimmed">{finding.description}</Text>
                    {finding.supervisorNote && <Alert color="blue" mt="sm" title="Orientação do líder">{finding.supervisorNote}</Alert>}
                    <SimpleGrid cols={{ base: 1, sm: 2 }} mt="sm"><Text size="xs"><b>Prazo:</b> {formatDate(finding.dueAt)}</Text><Text size="xs"><b>Categoria:</b> {finding.category || "—"}</Text></SimpleGrid>
                    {(finding.interactions?.length ?? 0) > 0 && <Accordion mt="sm" variant="contained"><Accordion.Item value={`hist-${finding.id}`}><Accordion.Control>Histórico da correção</Accordion.Control><Accordion.Panel><Stack gap={4}>{(finding.interactions ?? []).map((i) => <Text key={i.id} size="xs" c="dimmed"><b>{i.user?.name || i.user?.email || "Usuário"}</b>: {label(i.action)}{i.note ? ` — ${i.note}` : ""}</Text>)}</Stack></Accordion.Panel></Accordion.Item></Accordion>}
                    {!CLOSED.has(finding.status)&&retiredAutomaticFinding(finding)&&<Alert color="orange" mt="sm">Aguardando reavaliação do gestor pelo Extrato de Movimentações. Este apontamento usa critérios anteriores.</Alert>}<Group mt="md">
                      {!previewAudits && ["SENT", "RETURNED", "IN_PROGRESS"].includes(finding.status) && !retiredAutomaticFinding(finding) && <Button size="xs" color="green" variant={done.includes(finding.id)?"filled":"light"} aria-pressed={done.includes(finding.id)} onClick={()=>setDone(current=>current.includes(finding.id)?current.filter(id=>id!==finding.id):[...current,finding.id])}>{done.includes(finding.id)?"✓ Feito":"Feito"}</Button>}
                      {finding.status === "PENDING_VALIDATION" && <Alert color="yellow" py={6}>Aguardando check do líder.</Alert>}
                      {finding.status === "VALIDATED" && <Badge color="green">Correção validada</Badge>}
                    </Group>
                  </Paper>)}
                </Stack>
              </Accordion.Panel>
            </Accordion.Item></Accordion></Paper>;
          })}
        </SimpleGrid>
      )}

      <Modal opened={!!modal} onClose={() => {if(!sending)setModal(null);}} title="Enviar correções para validação" centered>
        {modal && <Stack><Text fw={700}>{modal.client}</Text><Text size="sm">{modal.ids.length} ajuste(s) marcado(s) como feito(s). A observação ficará registrada em cada item.</Text><Textarea label="O que foi feito?" description="Explique as correções realizadas. O gestor ainda irá validar os itens." required minRows={5} maxLength={10000} value={modal.note} onChange={(e) => setModal({ ...modal, note: e.currentTarget.value })} /><Button color="green" loading={sending} disabled={!modal.note.trim()} onClick={async () => { setSending(true);try { await complete(modal.ids,modal.note); setModal(null); } catch (error) { notifications.show({ color: "red", title: "Auditoria", message: error instanceof Error ? error.message : "Erro inesperado." }); }finally{setSending(false);} }}>Enviar para validação</Button></Stack>}
      </Modal>
    </Stack>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <Paper withBorder radius="lg" p="md"><Text size="xs" c="dimmed" fw={700} tt="uppercase">{label}</Text><Text fz={28} fw={800}>{value}</Text></Paper>;
}
