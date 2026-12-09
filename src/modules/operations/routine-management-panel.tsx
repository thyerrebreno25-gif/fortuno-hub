"use client";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {automaticRoutine} from "./automatic-routines";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Alert, Badge, Button, Group, Loader, Modal, Paper, Select, SimpleGrid, Stack, Switch, Table, Text, Textarea, TextInput, Tooltip } from "@mantine/core";
import { IconTrash, IconPlus, IconSearch } from "@tabler/icons-react";
import { CollapsibleOperationFilters } from "./collapsible-filters";
import { duplicateRoutineIds, emptyRoutineFilters, filterConfiguredRoutines, type ConfiguredRoutine } from "./routine-filters";
import {fortnightAuditOwner} from "./report-routine";
import {inheritedRoutineFamily,reconciliationFamily,reconciliationOwner} from "./routine-ownership";
import { routineScheduleLabel } from "./routine-schedule";
import {RoutineEditControl} from "./routine-edit-control";
import { canonicalTeam } from "./teams";

import {RoutineSectionDeleteControl} from "./routine-section-delete-control";
import {RoutineSectionDialog} from "./routine-section-dialog";
import {RoutineConfigureDialog} from "./routine-configure-dialog";
import {routineColumns,routineCellIndex,routineCellKey,type RoutineClient,type RoutineProcess,type RoutineColumn} from "./routine-matrix";
import styles from "./routine-matrix.module.css";

const dateLabel = (date: string) => date.slice(0, 10).split("-").reverse().join("/");
const priorityLabel: Record<string, string> = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", CRITICAL: "Crítica" };
type Impact = { total: number; completed: number; running: number; fingerprint: string };
export function RoutineManagementPanel({ routines, clients, processes, canDelete, onChanged, members = [], teams = [] }: { routines: ConfiguredRoutine[]; clients:RoutineClient[];processes:RoutineProcess[];canDelete: boolean; onChanged: () => Promise<void>; members?: {id:string;name:string|null;email:string}[]; teams?: string[] }) {
  const synchronized=useRef(false);
  const [transfer,setTransfer]=useState<ConfiguredRoutine|null>(null),[transferResponsible,setTransferResponsible]=useState<string|null>(null),[controlBusy,setControlBusy]=useState(false);
  const [filters, setFilters] = useState(emptyRoutineFilters);
  const [search,setSearch]=useState(""),[configure,setConfigure]=useState<{client:RoutineClient;column:RoutineColumn}|null>(null),[cell,setCell]=useState<{client:RoutineClient;column:RoutineColumn}|null>(null);
  const [sectionOpen,setSectionOpen]=useState(false);
  const columns=useMemo(()=>routineColumns([...processes,...routines.filter(r=>!processes.some(p=>p.id===r.processId)).map(r=>r.process)]),[processes,routines]);
  const [missingWindow,setMissingWindow]=useState<{client:RoutineClient;column:RoutineColumn;processId:string}|null>(null);
  const [busyCell,setBusyCell]=useState("");
  const [pendingActivation,setPendingActivation]=useState<{client:RoutineClient;column:RoutineColumn;processId:string;resumeId:string}|null>(null);
  const [toggling,setToggling]=useState(false),[toggleError,setToggleError]=useState(""),[toggleResult,setToggleResult]=useState("");
  const [selected, setSelected] = useState<ConfiguredRoutine | null>(null), [impact, setImpact] = useState<Impact | null>(null);
  const [reason, setReason] = useState(""), [confirmation, setConfirmation] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const duplicates = useMemo(() => duplicateRoutineIds(routines), [routines]);
  const filtered = useMemo(() => filterConfiguredRoutines(routines, filters, duplicates), [routines, filters, duplicates]);
  const index=useMemo(()=>routineCellIndex(routines,columns),[routines,columns]);
  const visibleColumns=columns.filter(c=>!filters.processId||c.processId===filters.processId||filtered.some(r=>r.processId===filters.processId&&index.get(routineCellKey(r.clientId,c.id))?.some(x=>x.id===r.id)));
  const visibleClients=clients.filter(client=>(!filters.clientId||client.id===filters.clientId)&&client.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))&&(!(filters.responsibleId||filters.processId||filters.from||filters.to||filters.duplicatesOnly)||filtered.some(r=>r.clientId===client.id)));
  async function control(body:Record<string,unknown>){setControlBusy(true);setToggleError("");try{const response=await fetch("/api/operations/routine-controls",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(result.error);await onChanged();setTransfer(null);setToggleResult(result.warning||(body.action==="transfer"?`${result.transferred} atividade(s) transferida(s). Tempos registrados preservados.`:"Rotinas atualizadas."));}catch(e){setToggleError(e instanceof Error?e.message:"Não foi possível atualizar.");}finally{setControlBusy(false);}}
  useEffect(()=>{
   if(!canDelete||synchronized.current)return;synchronized.current=true;
   void (async()=>{
    const response=await fetch("/api/operations/routine-controls",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"synchronize"})});
    const result=await response.json();if(!response.ok)throw new Error(result.error);
    let changed=Boolean(result.transferred),after:string|undefined;
    do{
     const refresh=await fetch("/api/operations/calendar-refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({after})});
     const calendar=await refresh.json();if(!refresh.ok)throw new Error(calendar.error);
     changed=changed||Boolean(calendar.changed);after=calendar.next||undefined;
    }while(after);
    if(changed)await onChanged();
   })().catch(e=>setToggleError(e instanceof Error?e.message:"Não foi possível sincronizar as rotinas."));
  },[canDelete,onChanged]);
  const active = Object.entries(filters).filter(([, value]) => Boolean(value)).length;
  const invalidPeriod = Boolean(filters.from && filters.to && filters.from > filters.to);
  async function activateAutomatic(client:RoutineClient,column:RoutineColumn,retry?:{processId:string;resumeId?:string},confirmWithoutPaymentWindow=false){
    if(toggling)return;setToggling(true);setBusyCell(routineCellKey(client.id,column.id));setToggleError("");setToggleResult("");
    try{
      let processId=retry?.processId||column.processId;
      if(!processId){const response=await fetch("/api/operations/processes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:column.processName,department:"Operação",notifyClient:column.notifyClient===true})});const body=await response.json();if(!response.ok)throw new Error(body.error||"Não foi possível preparar a rotina.");processId=body.process.id;}
      const response=await fetch("/api/operations/configurations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:client.id,processId,notifyClient:column.notifyClient===true,resumeConfigurationId:retry?.resumeId,confirmWithoutPaymentWindow})});
      const body=await response.json();
      if(!response.ok&&body.requiresPaymentWindowConfirmation){setMissingWindow({client,column,processId:processId!});return;}
      if(!response.ok){if(body.configurationId)setPendingActivation({client,column,processId:processId!,resumeId:body.configurationId});throw new Error(body.error||"Não foi possível ativar a rotina.");}
      setPendingActivation(null);setToggleResult(body.warning||"Rotina ativada com os dias e responsável definidos automaticamente.");
    }catch(cause){setToggleError(cause instanceof Error?cause.message:"Não foi possível ativar a rotina.");}
    finally{try{await onChanged();}catch{setToggleError("Atualize a tabela para conferir a situação da rotina.");}finally{setToggling(false);setBusyCell("");}}
  }
  async function uncheck(client:RoutineClient,column:RoutineColumn){
    const rows=index.get(routineCellKey(client.id,column.id))||[];if(pendingActivation?.client.id===client.id&&pendingActivation.column.id===column.id)setPendingActivation(null);if(toggling||!rows.length)return;setToggling(true);setBusyCell(routineCellKey(client.id,column.id));setToggleError("");setToggleResult("");
    try{const response=await fetch("/api/operations/configurations/uncheck",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:client.id,columnId:column.id,routines:rows.map(r=>({id:r.id,updatedAt:r.updatedAt}))})});const body=await response.json();if(!response.ok)throw new Error(body.error||"Não foi possível desmarcar a rotina.");await onChanged();setToggleResult((body.warning?body.warning+" ":"")+body.removed+" atividade(s) futura(s) não iniciada(s) retirada(s). Histórico, tarefas de hoje e atividades já iniciadas preservados.");}catch(cause){setToggleError(cause instanceof Error?cause.message:"Não foi possível desmarcar a rotina.");await onChanged();}finally{setToggling(false);setBusyCell("");}
  }
  async function preview(routine: ConfiguredRoutine) {
    setSelected(routine); setImpact(null); setReason(""); setConfirmation(""); setError(""); setBusy(true);
    try {
      const response = await fetch(`/api/operations/configurations/${encodeURIComponent(routine.id)}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível conferir a rotina.");
      setImpact(body.impact);
    } catch (error) { setError(error instanceof Error ? error.message : "Erro ao conferir a rotina."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!selected || !impact || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/operations/configurations/${encodeURIComponent(selected.id)}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason, confirmation, fingerprint: impact.fingerprint }) });
      const body = await response.json();
      if (!response.ok) { if (response.status === 409) setImpact(null); throw new Error(body.error || "Não foi possível excluir a rotina."); }
      setSelected(null); await onChanged();setToggleResult(body.warning||"Rotina excluída.");
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível excluir a rotina."); }
    finally { setBusy(false); }
  }
  return <Stack>
    <Group justify="space-between" align="flex-end"><div><Text fw={700} size="lg">Rotinas por cliente</Text><Text size="sm" c="dimmed">Ative a chave para gerar atividades. Desative para retirar as futuras não iniciadas. Botão direito para editar ou transferir a rotina. A lixeira no cabeçalho exclui a seção de todos os clientes.</Text></div><TextInput aria-label="Buscar cliente nas rotinas" placeholder="Buscar cliente" leftSection={<IconSearch size={17}/>} value={search} onChange={event=>setSearch(event.currentTarget.value)}/></Group>
    <CollapsibleOperationFilters title="Filtros das rotinas" summary={`${visibleClients.length} cliente(s) · ${filtered.length} de ${routines.length} rotina(s)${active ? ` · ${active} filtro(s) ativo(s)` : " · todos os colaboradores e clientes"}`}>
      <Stack gap="sm"><SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Select clearable searchable label="Colaborador" placeholder="Todos" data={members.map(m=>({value:m.id,label:m.name||m.email}))} value={filters.responsibleId || null} onChange={value => setFilters(current => ({ ...current, responsibleId: value || "" }))}/>
        <Select clearable searchable label="Cliente" placeholder="Todos" data={clients.map(c=>({value:c.id,label:c.name}))} value={filters.clientId || null} onChange={value => setFilters(current => ({ ...current, clientId: value || "" }))}/>
        <Select clearable searchable label="Processo" placeholder="Todos" data={processes.map(p=>({value:p.id,label:p.name}))} value={filters.processId || null} onChange={value => setFilters(current => ({ ...current, processId: value || "" }))}/>
      </SimpleGrid><SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput type="date" label="Vigência: de" value={filters.from} onChange={event => { const value = event.currentTarget.value; setFilters(current => ({ ...current, from: value })); }}/>
        <TextInput type="date" label="Vigência: até" value={filters.to} min={filters.from || undefined} error={invalidPeriod ? "A data final deve ser igual ou posterior à inicial." : undefined} onChange={event => { const value = event.currentTarget.value; setFilters(current => ({ ...current, to: value })); }}/>
      </SimpleGrid><Text size="xs" c="dimmed">Mostra rotinas vigentes em algum momento do período, inclusive as iniciadas antes dele.</Text>
      <Group justify="space-between"><Switch label="Somente possíveis duplicadas" checked={filters.duplicatesOnly} onChange={event => { const checked = event.currentTarget.checked; setFilters(current => ({ ...current, duplicatesOnly: checked })); }}/><Button variant="subtle" size="xs" disabled={!active} onClick={() => setFilters(emptyRoutineFilters)}>Limpar filtros</Button></Group></Stack>
    </CollapsibleOperationFilters>
    {filters.duplicatesOnly && <Alert color="yellow">As sinalizações comparam cliente, processo, colaborador, equipe e a mesma programação. Confira cada rotina antes de excluir.</Alert>}
    {toggleError&&<Alert color="red">{toggleError}{pendingActivation&&<Button mt="xs" size="xs" loading={toggling} onClick={()=>void activateAutomatic(pendingActivation.client,pendingActivation.column,pendingActivation)}>Retomar geração</Button>}</Alert>}{toggleResult&&<Alert color="teal" withCloseButton onClose={()=>setToggleResult("")}>{toggleResult}</Alert>}
    <Paper withBorder radius="md" className={styles.frame}><div className={styles.scroller} role="region" aria-label="Tabela de rotinas por cliente" tabIndex={0}><Table className={styles.table} verticalSpacing="sm" horizontalSpacing="md"><Table.Thead><Table.Tr><Table.Th className={styles.clientHeading} scope="col">Cliente <Text size="sm" fw={400} c="dimmed">{visibleClients.length} de {clients.length} cadastrados</Text></Table.Th>{visibleColumns.map(column=><Table.Th key={column.id} scope="col" className={styles.heading}><Group gap={4} justify="center" wrap="nowrap"><Text size="sm" fw={600} style={{flex:1}}>{column.label}</Text>{canDelete&&column.id.startsWith("process-")&&column.processId&&<RoutineSectionDeleteControl id={column.processId} name={column.label} onChanged={onChanged} onDeleted={setToggleResult}/>}</Group></Table.Th>)}<Table.Th className={styles.heading}>{canDelete?<Button variant="light" size="sm" leftSection={<IconPlus size={16}/>} onClick={()=>setSectionOpen(true)}>Adicionar seção</Button>:"Outras seções"}</Table.Th></Table.Tr></Table.Thead><Table.Tbody>{!invalidPeriod&&visibleClients.map(client=><Table.Tr key={client.id}><Table.Th scope="row" className={styles.clientCell}><Text fw={650} size="sm">{client.name}</Text><Group gap={6} mt={4}><Text size="xs" c="dimmed">Cluster {client.cluster}</Text>{client.active===false&&<Badge size="xs" color="gray">Inativo</Badge>}{client.suspended&&<Badge size="xs" color="orange">Suspenso</Badge>}{client.onboarding&&<Badge size="xs" color="blue">Onboarding</Badge>}</Group>{canDelete&&<Group gap={4} mt={6}><Button size="compact-xs" variant="subtle" color={client.suspended?"teal":"orange"} disabled={controlBusy} onClick={()=>void control({clientId:client.id,action:client.suspended?"resume":"suspend"})}>{client.suspended?"Reativar":"Suspender"}</Button><Button size="compact-xs" variant={client.onboarding?"light":"subtle"} disabled={controlBusy} onClick={()=>void control({clientId:client.id,action:"onboarding",enabled:!client.onboarding})}>Onboarding</Button></Group>}</Table.Th>{visibleColumns.map(column=>{const entries=index.get(routineCellKey(client.id,column.id))||[];return <Table.Td key={column.id} className={styles.cell}><Tooltip multiline w={280} label={entries.length?entries.map(r=>(r.responsible?.name||r.responsible?.email||"Responsável do cliente")+" · "+routineScheduleLabel(r.recurrenceType,r.recurrenceData)).join(" | ")+". Botão direito para editar.":"Marcar "+column.label}><button type="button" role="switch" aria-checked={entries.length>0} aria-busy={busyCell===routineCellKey(client.id,column.id)||undefined} aria-label={`${entries.length?"Desmarcar":"Marcar"} ${column.label} para ${client.name}`} className={styles.switch} data-checked={entries.length>0||undefined} disabled={!canDelete||toggling||controlBusy||client.suspended} onClick={()=>{if(!entries.length){if(automaticRoutine(column.processName))void activateAutomatic(client,column);else setConfigure({client,column});}else void uncheck(client,column);}} onContextMenu={event=>{event.preventDefault();if(toggling)return;if(entries.length)setCell({client,column});else if(canDelete){if(automaticRoutine(column.processName))void activateAutomatic(client,column);else setConfigure({client,column});}}}><span className={styles.switchThumb} aria-hidden="true">{busyCell===routineCellKey(client.id,column.id)?<Loader size={13} color={entries.length?"teal":"red"}/>:null}</span><span className={styles.switchState} aria-hidden="true">{entries.length?"Marcada":"Desmarcada"}</span></button></Tooltip></Table.Td>;})}<Table.Td className={styles.cell}><Text size="sm" c="dimmed">—</Text></Table.Td></Table.Tr>)}</Table.Tbody></Table></div>{(!visibleClients.length||invalidPeriod)&&<Text p="xl" ta="center" c="dimmed">{invalidPeriod?"Confira o período dos filtros.":"Nenhum cliente para os filtros selecionados."}</Text>}</Paper>
    <Group justify="space-between"><Text size="sm" c="dimmed">{routines.length} rotina(s) configurada(s) · {clients.length} clientes cadastrados</Text><Text size="xs" c="dimmed">Role a tabela para consultar todas as seções.</Text></Group>
    {configure&&<RoutineConfigureDialog reportResponsibleId={(()=>{try{return fortnightAuditOwner(routines,configure.client.id);}catch{return null;}})()} inheritedResponsibleId={(()=>{const family=inheritedRoutineFamily(configure.column.processName);if(!family)return null;try{return reconciliationOwner(routines,configure.client.id,family);}catch{return null;}})()} key={configure.client.id+configure.column.id} client={configure.client} column={configure.column} members={members} teams={teams} onClose={()=>setConfigure(null)} onChanged={onChanged}/>}
    <Modal opened={Boolean(cell)} onClose={()=>setCell(null)} title="Rotinas do cliente" size="lg" centered><Stack>{cell&&<><div><Text fw={700}>{cell.client.name}</Text><Text c="dimmed">{cell.column.label}</Text></div>{(index.get(routineCellKey(cell.client.id,cell.column.id))||[]).map(routine=>{const schedule=(routine.recurrenceData||{}) as Record<string,string>;return <Paper key={routine.id} withBorder p="md" radius="md"><Stack gap="xs"><Group justify="space-between"><Text fw={600}>{routine.responsible?.name||routine.responsible?.email||"Sem colaborador definido"}</Text>{duplicates.has(routine.id)&&<Badge color="orange">Possível duplicada</Badge>}</Group><Text size="sm">{routineScheduleLabel(routine.recurrenceType,routine.recurrenceData)}</Text><Text size="sm" c="dimmed">{dateLabel(schedule.startDate||routine.createdAt)}{schedule.endDate?` até ${dateLabel(schedule.endDate)}`:" · sem fim"} · {canonicalTeam(routine.team)||"Sem equipe"} · {priorityLabel[routine.priority]}</Text>{canDelete&&<Group justify="flex-end"><Button variant="light" size="xs" onClick={()=>{setTransfer(routine);setTransferResponsible(routine.responsibleId);}}>Transferir rotina</Button><RoutineEditControl routine={routine} members={members} teams={teams} onChanged={onChanged}/><ActionIcon color="red" variant="light" aria-label={`Excluir rotina ${routine.process.name} de ${routine.client.name}`} onClick={()=>{setCell(null);void preview(routine);}}><IconTrash size={17}/></ActionIcon></Group>}</Stack></Paper>;})}{canDelete&&!automaticRoutine(cell.column.processName)&&<Button variant="light" leftSection={<IconPlus size={16}/>} onClick={()=>{setConfigure(cell);setCell(null);}}>Adicionar outra programação</Button>}</>}</Stack></Modal>
    <Modal opened={Boolean(transfer)} onClose={()=>!controlBusy&&setTransfer(null)} title="Transferir rotina" centered><Stack>{toggleError&&<Alert color="red">{toggleError}</Alert>}<Text fw={700}>{transfer?.client.name} · {transfer?.process.name}</Text><Text size="sm">Todas as atividades já criadas desta rotina passam ao novo responsável. Cronômetros ativos serão pausados e os tempos preservados.</Text>{transfer&&(inheritedRoutineFamily(transfer.process.name)||reconciliationFamily(transfer.process.name))&&<Alert>Esta transferência atualiza também a conciliação e as rotinas vinculadas ao mesmo responsável deste cliente.</Alert>}<Select label="Novo responsável" searchable required data={members.map(m=>({value:m.id,label:m.name||m.email}))} value={transferResponsible} onChange={setTransferResponsible}/><Button loading={controlBusy} disabled={!transferResponsible} onClick={()=>transfer&&void control({action:"transfer",clientId:transfer.clientId,routineId:transfer.id,expectedUpdatedAt:transfer.updatedAt,responsibleId:transferResponsible})}>Transferir atividades e rotina</Button></Stack></Modal>
    <Modal opened={Boolean(missingWindow)} onClose={()=>setMissingWindow(null)} title="Cliente sem agenda de pagamentos" centered><Stack><Alert color="orange">Este cliente não possui dias de agenda de pagamentos configurados. Esta atividade depende desses dias para gerar ocorrências.</Alert><Text size="sm">Deseja manter a rotina ativa aguardando uma agenda? Nenhuma atividade será gerada enquanto o cliente estiver sem dias de pagamento. Ao configurar a agenda, os próximos lançamentos serão gerados automaticamente.</Text><Group justify="flex-end"><Button variant="default" onClick={()=>setMissingWindow(null)}>Cancelar</Button><Button onClick={()=>{const pending=missingWindow;setMissingWindow(null);if(pending)void activateAutomatic(pending.client,pending.column,{processId:pending.processId},true);}}>Ativar aguardando agenda</Button></Group></Stack></Modal>
    <RoutineSectionDialog opened={sectionOpen} onClose={()=>setSectionOpen(false)} onChanged={onChanged}/>
    <Modal opened={Boolean(selected)} onClose={() => { if (!busy) setSelected(null); }} centered size="lg" title="Excluir esta rotina" closeOnClickOutside={!busy} closeOnEscape={!busy} withCloseButton={!busy}><Stack>
      {selected && <Paper withBorder p="md"><Text fw={700}>{selected.client.name}</Text><Text>{selected.process.name}</Text><Text size="sm" c="dimmed">{selected.responsible?.name || selected.responsible?.email || "Sem colaborador definido"} · {routineScheduleLabel(selected.recurrenceType, selected.recurrenceData)}</Text></Paper>}
      {busy && !impact && <FortunoLoading withinPanel variant="panel" label="Carregando rotina"/>}{error && <Alert color="red">{error}</Alert>}
      {impact && <Alert color="red" title={`${impact.total} atividade(s) desta rotina serão removidas da agenda`}>
        Inclui {impact.completed} concluída(s) e {impact.running} em andamento. Cronômetros abertos serão encerrados. O histórico fica preservado internamente como excluído. As outras rotinas deste cliente permanecem na agenda.
      </Alert>}
      {!impact && !busy && selected && <Button variant="light" onClick={() => void preview(selected)}>Conferir novamente</Button>}
      <Textarea label="Justificativa" required value={reason} onChange={event => setReason(event.currentTarget.value)} placeholder="Ex.: rotina cadastrada em duplicidade" minRows={2}/>
      <TextInput label='Digite "EXCLUIR ROTINA" para confirmar' value={confirmation} onChange={event => setConfirmation(event.currentTarget.value)}/>
      <Group justify="flex-end"><Button variant="default" disabled={busy} onClick={() => setSelected(null)}>Cancelar</Button><Button color="red" loading={busy} disabled={!impact || reason.trim().length < 5 || confirmation.trim().toUpperCase() !== "EXCLUIR ROTINA"} onClick={() => void remove()}>Excluir somente esta rotina</Button></Group>
    </Stack></Modal>
  </Stack>;
}
