"use client";
import { useEffect, useRef, useState } from "react";
import { Alert, Avatar, Button, Group, Paper, ScrollArea, Stack, Text } from "@mantine/core";
import OperatorWorkspace, { type OperatorAudit } from "./operator-workspace";
import { AuditBulkAssignment } from "./bulk-assignment";
import { AuditBulkReview } from "./bulk-review";
import { AuditTeamReportDownload } from "./team-report-download";
import { FortunoLoading } from "@/components/ui/fortuno-loading";
type Operator = { id: string; name: string; pending: number; validation: number };
export default function AuditEmployeeWorkspace({onChanged}:{onChanged?:()=>void}={}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [canCompleteOthers, setCanCompleteOthers] = useState(false);
  const [operators, setOperators] = useState<Operator[]>([]), [operatorId, setOperatorId] = useState<string | null>(null), [audits, setAudits] = useState<OperatorAudit[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(""), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/audit/operators" + (operatorId ? "?operatorId=" + encodeURIComponent(operatorId) : ""), { signal: controller.signal, cache: "no-store" }).then(async response => {
      const body = await response.json(); if (!response.ok) throw Error(body.error || "Não foi possível abrir os colaboradores.");
      if (!controller.signal.aborted) { setOperators(body.operators); setAudits(body.audits); setCanCompleteOthers(body.canCompleteOthers === true); if (!operatorId && body.operators[0]) { setOperatorId(body.operators[0].id); return; } setLoading(false); }
    }).catch(cause => { if (!controller.signal.aborted) { setError(cause instanceof Error ? cause.message : "Falha na consulta."); setLoading(false); } });
    return () => controller.abort();
  }, [operatorId, refresh]);
  function reload() { setLoading(true); setError(""); setRefresh(n => n + 1); }
  const selected = operators.find(o => o.id === operatorId);
  return <Stack gap="md"><Group justify="space-between"><div><Text fw={700}>Ajustes por colaborador</Text><Text size="sm" c="dimmed">Veja a mesma carteira de correções do responsável, dentro do seu acesso de gestão.</Text></div><Group gap="xs"><AuditTeamReportDownload/><Button variant="default" size="compact-sm" aria-label="Colaboradores anteriores" onClick={()=>viewport.current?.scrollBy({left:-460,behavior:"smooth"})}>‹</Button><Button variant="default" size="compact-sm" aria-label="Próximos colaboradores" onClick={()=>viewport.current?.scrollBy({left:460,behavior:"smooth"})}>›</Button><Button variant="default" onClick={reload}>Atualizar</Button></Group></Group>
    <ScrollArea viewportRef={viewport} type="auto" offsetScrollbars><Group wrap="nowrap" gap="sm" pb="xs">{operators.map(o => <Paper key={o.id} component="button" type="button" withBorder radius="md" p="md" aria-pressed={operatorId===o.id} onClick={() => { if(operatorId===o.id)return;setLoading(true); setError(""); setAudits([]); setOperatorId(o.id); }} style={{ minWidth: 210, textAlign: "left", cursor: "pointer", borderColor: operatorId === o.id ? "var(--mantine-primary-color-filled)" : undefined, background: operatorId === o.id ? "var(--mantine-primary-color-light)" : undefined }}><Group wrap="nowrap"><Avatar radius="xl">{o.name.split(" ").slice(0, 2).map(n => n[0]).join("")}</Avatar><div><Text size="sm" fw={700}>{o.name}</Text><Text size="xs" c="dimmed">{o.pending} com operador · {o.validation} para conferir</Text></div></Group></Paper>)}</Group></ScrollArea>
    {error && <Alert color="red">{error}</Alert>}
    {loading ? <FortunoLoading withinPanel variant="panel" label="Carregando ajustes do colaborador" /> : !error && selected ? <>
      <AuditBulkReview key={"review:"+selected.id+":"+refresh} findings={audits.filter(a=>a.canReview).flatMap(a=>a.findings.map(f=>({...f,title:`${a.client.name} · ${a.periodStart?.slice(0,10)||"Sem período"} a ${a.periodEnd?.slice(0,10)||"—"} · ${f.title}`})))} onChanged={()=>{reload();onChanged?.();}} />
      <AuditBulkAssignment key={selected.id + ":" + refresh} findings={audits.flatMap(a => a.findings.map(f=>({...f,title:`${a.client.name} · ${a.periodStart?.slice(0,10)||"Sem período"} a ${a.periodEnd?.slice(0,10)||"—"} · ${f.title}`})))} operators={operators} onChanged={()=>{reload();onChanged?.();}} />
      <OperatorWorkspace key={selected.id + ":" + refresh} previewAudits={audits} operatorName={selected.name} canComplete={canCompleteOthers} onCompleted={()=>{reload();onChanged?.();}} />
    </> : <Alert>Nenhum responsável disponível na sua equipe.</Alert>}
  </Stack>;
}
