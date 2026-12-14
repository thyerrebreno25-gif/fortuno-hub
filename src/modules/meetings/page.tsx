"use client";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import { FilterPanel } from "@/components/filter-panel";
import { useCallback, useEffect, useRef, useState } from "react";
import {Alert,Autocomplete,Badge,Button,Checkbox,Group,Modal,MultiSelect,Paper,Tabs,Select,SimpleGrid,Stack,TagsInput,Text,Textarea,TextInput,Title} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCalendar, IconPlus, IconRefresh } from "@tabler/icons-react";
import { MeetingNotesPanel } from "./notes-panel";
import { MeetingChecklist } from "./checklist";
import { MeetingReportPanel } from "./report-panel";
import {TranscriptOrganization} from "./transcript-organization";
import {FathomSettings,FathomMeetingPanel} from "./fathom-panel";
import { RecordingCapture } from "./recording-capture";
import { MeetingRecurrenceFields, recurrencePreview, recurrenceValue, type RecurrenceForm } from "./recurrence-fields";
import { meetingPeriods } from "./list-filters";
import { meetingTypes } from "./model";
import {MeetingEditScopeDialog} from "./edit-scope-dialog";
import { formatMeetingDate, inputToIso, jsonRequest, localDateInput, meetingRequest, meetingStatus, type Meeting, type MeetingAction, type MeetingOptions } from "./client";
import styles from "./meetings.module.css";

type Summary = Pick<Meeting, "id" | "title" | "type" | "startsAt" | "status"> & { carryoverPending?:number; _count: { participants: number; actions: number }; actions: Array<{ completedAt: string | null }> };
const emptyForm = () => ({ responsibleId: "", title: "", type: "Alinhamento operacional (equipe)", externalEmails: [] as string[], generateMeet: false, fathomEnabled:false, startsAt: localDateInput(new Date()), endsAt: localDateInput(new Date(Date.now() + 3600000)), agenda: "", notes: "", location: "", status: "SCHEDULED", participantIds: [] as string[] });
export function MeetingsPage() {
  const [options, setOptions] = useState<MeetingOptions | null>(null), [meetings, setMeetings] = useState<Summary[]>([]), [meeting, setMeeting] = useState<Meeting | null>(null);
  const [canManage, setCanManage] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [scope, setScope] = useState("mine"), [period, setPeriod] = useState("upcoming"), [from, setFrom] = useState(""), [to, setTo] = useState("");
  const listSequence = useRef(0), detailSequence = useRef(0), selectedMeeting = useRef<string | null>(null);
  const [q, setQ] = useState(""), [query, setQuery] = useState(""), [page, setPage] = useState(0), [hasMore, setHasMore] = useState(false);
  const [editScopeOpen,setEditScopeOpen]=useState(false),[ownerScopeOpen,setOwnerScopeOpen]=useState(false);
  const [modal, setModal] = useState(false), [editing, setEditing] = useState(false), [form, setForm] = useState(emptyForm);
  const [actionModal, setActionModal] = useState(false), [editingAction, setEditingAction] = useState<MeetingAction | null>(null);
  const [task, setTask] = useState(() => ({ title: "", description: "", responsibleId: "", dueAt: localDateInput(new Date(Date.now() + 86400000)) }));
  const [recurrence, setRecurrence] = useState<RecurrenceForm>({frequency:"NONE",weekdays:[1,2,3,4,5],until:""});
  const [creationKey, setCreationKey] = useState("");
  const [notePending, setNotePending] = useState(false);
  const [responsibleOpen,setResponsibleOpen]=useState(false),[newResponsible,setNewResponsible]=useState<string|null>(null);
  const [trash,setTrash]=useState(false),[deleteOpen,setDeleteOpen]=useState(false);
  const report = (error: unknown) => notifications.show({ color: "red", title: "Central de reuniões", message: error instanceof Error ? error.message : "Falha ao concluir a ação." });
  const loadList = useCallback(async () => {
    const sequence = ++listSequence.current;
    if(period==="custom"&&(!from||!to)){setMeetings([]);setHasMore(false);return;}
    const params = new URLSearchParams({page:String(page),q:query,scope,period,...(from?{from}:{}),...(to?{to}:{}),...(trash?{deleted:"1"}:{})});
    const result = await meetingRequest<{ meetings: Summary[]; hasMore: boolean }>(`/api/meetings?${params}`);
    if (sequence === listSequence.current) { setMeetings(result.meetings); setHasMore(result.hasMore); }
  }, [page, query, trash, scope, period, from, to]);
  const openMeeting = useCallback(async (id: string, deleted = false) => {
    const sequence = ++detailSequence.current;
    const result = await meetingRequest<{ meeting: Meeting; canManage: boolean }>(`/api/meetings?id=${encodeURIComponent(id)}${deleted?"&deleted=1":""}`);
    if (sequence !== detailSequence.current) return;
    if (selectedMeeting.current !== id) {selectedMeeting.current = id; setNotePending(false);}
    setMeeting(result.meeting); setCanManage(result.canManage);
    window.history.replaceState(null, "", `/reunioes?meeting=${encodeURIComponent(id)}${deleted?"&deleted=1":""}`);
  }, []);
  useEffect(() => {
    let active = true;
    meetingRequest<MeetingOptions>("/api/meetings?view=options").then((result) => { if (active) setOptions(result); }).catch((error) => { if (active) setError(error.message); });
    const id = new URLSearchParams(window.location.search).get("meeting");
    const deleted = new URLSearchParams(window.location.search).get("deleted") === "1";
    if(deleted) setTimeout(()=>setTrash(true),0);
    if (id) void Promise.resolve().then(() => openMeeting(id,deleted)).catch((error) => { if (active) setError(error.message); });
    const notificationOpened=(event:Event)=>{const href=(event as CustomEvent<{href:string}>).detail?.href;if(!href)return;const url=new URL(href,window.location.origin),id=url.pathname === "/reunioes"?url.searchParams.get("meeting"):null;if(id){const deleted=url.searchParams.get("deleted") === "1";setTrash(deleted);void openMeeting(id,deleted).catch(error=>{if(active)setError(error.message);});}};
    window.addEventListener("fortuno:notification-open",notificationOpened);
    return () => { active = false;window.removeEventListener("fortuno:notification-open",notificationOpened); };
  }, [openMeeting]);
  useEffect(() => { void Promise.resolve().then(loadList).catch((error) => setError(error.message)); }, [loadList]);
  useEffect(() => {
    if (trash || !meeting || (!(meeting.fathomEnabled && !meeting.fathomRecordings?.length) && !(meeting.generateMeet && !meeting.meetLink) && !meeting.calendarSync?.some(state=>state.connected && ["PENDING","PROCESSING"].includes(state.googleSyncStatus)) && !["PENDING","PROCESSING","WAITING_AUDIO"].includes(meeting.report?.status||"") && !meeting.recordings.some((item) => item.status === "TRANSCRIBING" || item.status === "READY" && options?.transcriptionConfigured))) return;
    const timer = setInterval(() => { if(document.visibilityState === "visible") void openMeeting(meeting.id).catch(() => {}); }, 10000);
    return () => clearInterval(timer);
  }, [meeting, openMeeting, options?.transcriptionConfigured, trash]);
  useEffect(() => {
    if (!meeting || trash || busy || modal || actionModal || responsibleOpen) return;
    const refresh = () => {if (!document.hidden) void openMeeting(meeting.id).catch(() => {});};
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {window.clearInterval(timer); window.removeEventListener("focus", refresh);};
  }, [meeting, trash, busy, modal, actionModal, responsibleOpen, openMeeting]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    try { await action();window.dispatchEvent(new Event("fortuno:notifications-refresh"));window.dispatchEvent(new Event("fortuno:calendar-changed")); } catch (error) { report(error); }
    finally { setBusy(false); }
  }
  function showForm(source?: Meeting, next = false) {
    setEditing(Boolean(source) && !next);
    setCreationKey(crypto.randomUUID());
    const until = new Date(+(source ? new Date(source.startsAt) : new Date()) + 89 * 86400000);
    setRecurrence({frequency:"NONE",weekdays:[1,2,3,4,5],until:localDateInput(until).slice(0,10)});
    const offset = next ? (source?.type === "Daily" ? 86400000 : 7 * 86400000) : 0;
    setForm(source ? { responsibleId: next && !options?.canAssignResponsible ? options?.userId || "" : source.responsibleId || source.createdById, title: source.title, type: source.type, externalEmails: source.externalEmails || [], generateMeet: source.generateMeet || false, fathomEnabled:Boolean(source.fathomEnabled), startsAt: localDateInput(new Date(+new Date(source.startsAt) + offset)), endsAt: localDateInput(new Date(+new Date(source.endsAt) + offset)), agenda: source.agenda, notes: next ? "" : source.notes, status: next ? "SCHEDULED" : source.status, location: source.location, participantIds: source.participants.map((item) => item.userId) } : { ...emptyForm(), responsibleId: options?.userId || "", generateMeet: Boolean(options?.googleConnected), participantIds: options ? [options.userId] : [] });
    setModal(true);
  }
  function saveMeetingForm(editScope:'single'|'following'){setEditScopeOpen(false);void run(async()=>{const result = await meetingRequest<{ meeting: { id: string }; createdCount?: number }>(editing && meeting ? `/api/meetings?id=${meeting.id}` : "/api/meetings", jsonRequest(editing ? "PATCH" : "POST", { ...form, editScope, creationKey, recurrence: editing ? null : recurrenceValue(recurrence), startsAt: inputToIso(form.startsAt), endsAt: inputToIso(form.endsAt), ...(editing && meeting ? { revision: meeting.revision } : {}) })); setModal(false); await openMeeting(result.meeting.id); await loadList(); notifications.show({ color: "green", message: `${result.createdCount && result.createdCount > 1 ? `${result.createdCount} reuniões criadas` : "Reunião salva"}. Convites e agendas estão na fila de atualização.` });});}
  function showTask(item?: MeetingAction, responsibleId?: string) {
    setEditingAction(item || null);
    setTask(item ? { title: item.title, description: item.description, responsibleId: item.responsibleId, dueAt: localDateInput(item.dueAt) } : { title: "", description: "", responsibleId: responsibleId || (meeting?.participants.some(item => item.userId === options?.userId) ? options?.userId : meeting?.participants[0]?.userId) || "", dueAt: localDateInput(new Date(Date.now() + 86400000)) });
    setActionModal(true);
  }
  const editable = Boolean(options?.permissions.canEdit) && !trash;
  const selectedOrganizerConnected = options?.connectedUserIds?.includes(form.responsibleId) || (!options?.connectedUserIds && form.responsibleId === options?.userId && options?.googleConnected);
  const recurrenceCheck = recurrencePreview(form.startsAt,form.endsAt,recurrence);
  function saveResponsible(editScope:'single'|'following'){setOwnerScopeOpen(false);if(meeting&&newResponsible)void run(async()=>{
        await meetingRequest(`/api/meetings?id=${meeting.id}`,jsonRequest("PATCH",{title:meeting.title,type:meeting.type,startsAt:meeting.startsAt,endsAt:meeting.endsAt,agenda:meeting.agenda,notes:meeting.notes,location:meeting.location,status:meeting.status,externalEmails:meeting.externalEmails,generateMeet:meeting.generateMeet,fathomEnabled:meeting.fathomEnabled||false,participantIds:meeting.participants.map(item=>item.userId),responsibleId:newResponsible,revision:meeting.revision,editScope}));
        setResponsibleOpen(false);await openMeeting(meeting.id);await loadList();notifications.show({color:"green",message:"Responsável atualizado."});
      });}
  return <div className={styles.page}>
    <div className={styles.hero}><Group justify="space-between"><div><Title order={2}>Central de Reuniões</Title></div><Group><FathomSettings canEdit={Boolean(options?.permissions.canEdit)}/><Button variant={trash?"light":"subtle"} onClick={()=>{setTrash(value=>!value);setPage(0);setMeeting(null);window.history.replaceState(null,"","/reunioes");}}>{trash?"Voltar às reuniões":"Excluídas"}</Button><Button variant="default" component="a" href="/agenda" leftSection={<IconCalendar size={16} />}>Minha agenda</Button><Button leftSection={<IconPlus size={16} />} disabled={!options?.permissions.canCreate || busy || trash} onClick={() => showForm()}>Criar reunião</Button></Group></Group></div>
    <Modal opened={deleteOpen && !!meeting} onClose={()=>setDeleteOpen(false)} title="Excluir reunião" centered><Stack><Text>Excluir “{meeting?.title}” e cancelar os compromissos vinculados nas agendas dos participantes? A reunião poderá ser recuperada em Excluídas.</Text><Group justify="flex-end"><Button variant="default" onClick={()=>setDeleteOpen(false)}>Voltar</Button><Button color="red" loading={busy} onClick={()=>meeting && void run(async()=>{await meetingRequest("/api/meetings",jsonRequest("DELETE",{id:meeting.id,revision:meeting.revision}));setDeleteOpen(false);setMeeting(null);window.history.replaceState(null,"","/reunioes");await loadList();notifications.show({color:"green",message:"Reunião excluída. Cancelamentos das agendas estão na fila de sincronização."});})}>Excluir reunião e cancelar agendas</Button></Group></Stack></Modal>
    {error && <Alert color="red" withCloseButton onClose={() => setError("")}>{error}</Alert>}
    {!options && !error && <FortunoLoading variant="panel" label="Carregando"/>}
    {options && <div className={styles.layout}>
      <Stack gap="sm"><FilterPanel title="Filtros de reuniões" activeCount={Number(scope!=="mine")+Number(period!=="upcoming")+Number(Boolean(query))}><Stack gap="sm"><Select label="Participação" allowDeselect={false} value={scope} onChange={value=>{setScope(value||"mine");setPage(0);}} data={[{value:"mine",label:"Minhas reuniões"},{value:"all",label:"Todas as reuniões permitidas"},{value:"responsible",label:"Sou responsável"}]} /><Select label="Período" allowDeselect={false} value={period} onChange={value=>{setPeriod(value||"upcoming");setPage(0);}} data={meetingPeriods} />{period==="custom"&&<><TextInput type="date" label="De" value={from} onChange={event=>{setFrom(event.currentTarget.value);setPage(0);}}/><TextInput type="date" label="Até" value={to} onChange={event=>{setTo(event.currentTarget.value);setPage(0);}}/></>}<Group wrap="nowrap"><TextInput aria-label="Buscar reuniões" placeholder="Buscar reunião ou tipo" value={q} onChange={(event) => setQ(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") { setPage(0); setQuery(q); } }} /><Button variant="light" onClick={() => { setPage(0); setQuery(q); }}>Buscar</Button></Group></Stack></FilterPanel><Text size="xs" c="dimmed">{scope==="all"?"Todas as reuniões permitidas":scope==="responsible"?"Sob minha responsabilidade":"Minhas reuniões"} · {meetingPeriods.find(item=>item.value===period)?.label} · {period==="past"||trash?"Mais recentes primeiro":"Mais próximas primeiro"}</Text>
        <div className={styles.list}>{!meetings.length && <Paper p="md" withBorder><Text c="dimmed" size="sm">Nenhuma reunião neste filtro. Crie a primeira para organizar as entregas do squad.</Text></Paper>}{meetings.map((item) => <button key={item.id} className={styles.meetingButton} aria-pressed={meeting?.id === item.id} disabled={busy} onClick={() => void run(() => openMeeting(item.id,trash))}><Group justify="space-between"><Badge size="xs" variant="light">{item.type}</Badge><Badge size="xs" color={item.status === "CANCELLED" ? "gray" : item.status === "COMPLETED" ? "green" : "blue"}>{meetingStatus[item.status]}</Badge></Group><Text fw={750} size="sm">{item.title}</Text><Text size="xs" c="dimmed">{formatMeetingDate(item.startsAt)}</Text><Text size="xs">{item._count.participants} participantes · {item.actions.filter((action) => action.completedAt).length}/{item._count.actions} entregas desta reunião</Text>{Boolean(item.carryoverPending)&&<Badge size="xs" variant="light" color="orange">{item.carryoverPending} pendência(s) de Dailies anteriores</Badge>}</button>)}</div>
        <Group justify="space-between"><Button size="xs" variant="subtle" disabled={!page || busy} onClick={() => setPage((value) => value - 1)}>Anterior</Button><Text size="xs">Página {page + 1}</Text><Button size="xs" variant="subtle" disabled={!hasMore || busy} onClick={() => setPage((value) => value + 1)}>Próxima</Button></Group>
      </Stack>
      {!meeting ? <Paper withBorder p="xl" radius="lg"><Stack align="center" py={50}><IconCalendar size={42} /><Title order={3}>Um espaço para cada alinhamento</Title><Text c="dimmed" ta="center">Selecione uma reunião para consultar a pauta, registrar notas e acompanhar o checklist de cada colaborador.</Text></Stack></Paper> : <Stack key={meeting.id}>
        <Paper withBorder radius="lg" p="lg"><Stack>
          <Group justify="space-between"><div><Badge variant="light">{meeting.type}</Badge><Title order={3} mt="xs">{meeting.title}</Title><Text size="sm" c="dimmed">{formatMeetingDate(meeting.startsAt)} até {formatMeetingDate(meeting.endsAt)} · Horário de Brasília</Text></div><Button size="xs" variant="subtle" leftSection={<IconRefresh size={14} />} disabled={busy} onClick={() => void run(() => openMeeting(meeting.id,trash))}>Atualizar</Button></Group>
          <Group gap="xs"><Badge color={meeting.status === "CANCELLED" ? "gray" : "blue"}>{meetingStatus[meeting.status]}</Badge>{meeting.participants.map(({ user }) => <Badge key={user.id} variant="outline" color="gray">{user.name || user.email}</Badge>)}</Group>
          <Group justify="space-between"><Text size="sm">Responsável: {meeting.participants.find(person=>person.userId===(meeting.responsibleId || meeting.createdById))?.user.name || meeting.participants.find(person=>person.userId===(meeting.responsibleId || meeting.createdById))?.user.email || "Não informado"}</Text>{canManage&&editable&&<Button size="compact-xs" variant="subtle" disabled={busy} onClick={()=>{setNewResponsible(meeting.responsibleId||meeting.createdById);setResponsibleOpen(true);}}>Alterar responsável</Button>}</Group>
          {meeting.recurrenceData && <Badge variant="light" w="fit-content">Ocorrência de reunião recorrente · escolha o alcance ao editar</Badge>}
          {meeting.meetLink && <Button component="a" href={meeting.meetLink} target="_blank" rel="noreferrer" w="fit-content">Entrar no Google Meet</Button>}
          {meeting.calendarSync && <Stack gap={4}><Text size="xs" fw={700}>Agendas dos participantes</Text>{meeting.calendarSync.map(state=><Text key={state.userId} size="xs" c={state.syncError?"orange":"dimmed"}>{meeting.participants.find(person=>person.userId===state.userId)?.user.name || meeting.participants.find(person=>person.userId===state.userId)?.user.email} · Hub: {trash || meeting.status === "CANCELLED" ? "cancelado" : "agendado"} · Google: {!state.connected ? "aguardando conexão" : state.googleSyncStatus === "SYNCED" ? "sincronizado" : state.syncError ? "precisa de atenção" : "sincronizando"}</Text>)}</Stack>}
          {meeting.integration?.syncError && <Alert color="orange">{meeting.integration.syncError}</Alert>}
          {meeting.generateMeet && !meeting.meetLink && <Text size="sm" c="dimmed">Link do Meet pendente. Confira a conexão Google do organizador e clique em Atualizar.</Text>}
          {meeting.externalEmails?.length > 0 && <Text size="sm">Convidados externos: {meeting.externalEmails.join(", ")}</Text>}
          {meeting.location && <Text size="sm" className={styles.prose}>Local / link: {meeting.location}</Text>}
          <div><Text fw={700} size="sm">Pauta</Text><Text size="sm" className={styles.prose} c={meeting.agenda ? undefined : "dimmed"}>{meeting.agenda || "Nenhuma pauta registrada."}</Text></div>
          {meeting.notes && <div><Text fw={700} size="sm">Ata / notas gerais</Text><Text size="sm" className={styles.prose}>{meeting.notes}</Text></div>}
          <Group>{canManage && options.permissions.canDelete && (trash ? <Button size="xs" variant="light" disabled={busy} onClick={()=>void run(async()=>{await meetingRequest(`/api/meetings?id=${meeting.id}`,jsonRequest("PATCH",{action:"restore",revision:meeting.revision}));setMeeting(null);await loadList();notifications.show({message:"Reunião recuperada como cancelada. Prepare uma nova reunião para agendá-la novamente."});})}>Restaurar reunião</Button> : <Button size="xs" color="red" variant="light" disabled={busy} onClick={()=>setDeleteOpen(true)}>Excluir reunião</Button>)}{canManage && editable && <Button size="xs" variant="light" disabled={busy} onClick={() => showForm(meeting)}>Editar reunião / ata</Button>}{options.permissions.canCreate && !trash && <Button size="xs" variant="default" disabled={busy} onClick={() => showForm(meeting, true)}>Preparar próxima reunião</Button>}</Group>
          {!options.remindersConfigured && <Alert color="orange">O resumo diário por e-mail aguarda configuração do agendador. Os avisos de pendências já aparecem na agenda e nas notificações do Hub.</Alert>}
          <Text size="xs" c="dimmed">Os convites aparecem no Fortuno Hub{options.emailConfigured ? " e são enviados por e-mail." : ". O envio por e-mail aguarda configuração."} Entregas pendentes continuam sendo lembradas, mesmo depois de realizar a reunião.</Text>
        </Stack></Paper>
        <MeetingReportPanel meeting={meeting} canManage={canManage} editable={editable} busy={busy} configured={options.transcriptionConfigured} pendingNote={notePending} onChanged={async()=>{await openMeeting(meeting.id);await loadList();}}/>
        <MeetingChecklist meeting={meeting} userId={options.userId} canManage={canManage && !trash} editable={editable} busy={busy} onAdd={responsibleId => showTask(undefined, responsibleId)} onEdit={showTask} onToggle={(item, completed) => void run(async () => { await meetingRequest("/api/meetings/actions", jsonRequest("PATCH", { id: item.id, meetingId: meeting.id, revision: item.revision, completed })); await openMeeting(meeting.id); await loadList(); })} onDelete={item => { if (window.confirm("Excluir esta tarefa e cancelar o compromisso vinculado?")) void run(async () => { await meetingRequest("/api/meetings/actions", jsonRequest("DELETE", { id: item.id, meetingId: meeting.id, revision: item.revision })); await openMeeting(meeting.id); await loadList(); }); }} />
        <Tabs defaultValue="notes"><Tabs.List><Tabs.Tab value="notes">Notas da equipe</Tabs.Tab><Tabs.Tab value="recordings">Gravações e transcrições</Tabs.Tab></Tabs.List><Tabs.Panel value="notes" pt="md"><MeetingNotesPanel key={meeting.id} meeting={meeting} userId={options.userId} canManage={canManage} editable={editable} onDraftChange={setNotePending} onChanged={() => openMeeting(meeting.id)}/>
        </Tabs.Panel><Tabs.Panel value="recordings" pt="md">
        <FathomMeetingPanel meeting={meeting}/>{editable && <details><summary>Gravação manual / arquivos anteriores</summary><RecordingCapture key={meeting.id} meetingId={meeting.id} configured={options.recordingConfigured} onSaved={() => void openMeeting(meeting.id).catch(report)} /></details>}
        {!!meeting.recordings.length&&<Paper withBorder radius="lg" p="lg"><Stack><Title order={4}>Gravações anteriores / envio manual</Title><Text size="xs" c="dimmed">A transcrição pode conter erros. Revise o texto antes de usá-lo na ata. {options.transcriptionConfigured ? "" : "A transcrição automática aguarda configuração da API OpenAI."}</Text>{!meeting.recordings.length && <Text size="sm" c="dimmed">Nenhum áudio anexado a esta reunião.</Text>}{meeting.recordings.map((item) => <Stack key={item.id} gap="xs"><Group justify="space-between"><Text fw={700} size="sm">{item.name}</Text><Badge>{({ UPLOADING: "Envio pendente", READY: "Áudio salvo", TRANSCRIBING: "Transcrevendo", DONE: "Transcrita", FAILED: "Revisar transcrição" } as Record<string, string>)[item.status]}</Badge></Group>{!trash && item.status !== "UPLOADING" && <audio controls preload="none" src={`/api/meetings/recordings?id=${encodeURIComponent(item.id)}`} />}{item.error && <Alert color="orange">{item.error}</Alert>}{item.transcript&&<TranscriptOrganization meetingId={meeting.id} recordingId={item.id} source="MANUAL" available={true}/>}{item.transcript && <Textarea label="Transcrição" value={item.transcript} readOnly autosize minRows={4} maxRows={14} />}{editable && options.transcriptionConfigured && ["READY", "FAILED", "TRANSCRIBING"].includes(item.status) && <Button size="xs" variant="light" w="fit-content" disabled={busy} onClick={() => void run(async () => { await meetingRequest("/api/meetings/recordings", jsonRequest("PATCH", { id: item.id, retry: true })); notifications.show({ message: "Solicitação de transcrição enviada. Áudios já em processamento não são duplicados." }); await openMeeting(meeting.id); })}>Tentar transcrição</Button>}</Stack>)}</Stack></Paper>}
        </Tabs.Panel></Tabs>
      </Stack>}
    </div>}
    <Modal opened={modal} onClose={() => !busy && setModal(false)} title={editing ? "Editar reunião" : "Criar reunião"} size="lg"><Stack>
      <TextInput label="Título" required value={form.title} maxLength={180} onChange={(event) => setForm({ ...form, title: event.currentTarget.value })} />
      <Autocomplete label="Tipo de reunião" data={meetingTypes} limit={20} comboboxProps={{ withinPortal: false }} description="Escolha uma sugestão ou escreva outro tipo." value={form.type} maxLength={100} onChange={(type) => setForm({ ...form, type })} />
      <SimpleGrid cols={{ base: 1, sm: 2 }}><TextInput type="datetime-local" label="Início · Brasília" required value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.currentTarget.value })} /><TextInput type="datetime-local" label="Término · Brasília" required value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.currentTarget.value })} /></SimpleGrid>
      {!editing && <MeetingRecurrenceFields value={recurrence} onChange={setRecurrence} startsAt={form.startsAt} endsAt={form.endsAt}/>}
      {editing && meeting?.recurrenceData && <Text size="xs" c="dimmed">Ao salvar, escolha se a alteração vale somente para esta reunião ou também para as próximas da mesma série.</Text>}
      <Select label="Responsável pela reunião" required searchable allowDeselect={false} disabled={!options?.canAssignResponsible && !(editing && canManage)} data={(options?.members || []).map(user=>({value:user.id,label:user.name || user.email}))} value={form.responsibleId} onChange={responsibleId=>{if(responsibleId)setForm({...form,responsibleId,participantIds:[...new Set([...form.participantIds,responsibleId])]});}}/>
      <MultiSelect label="Participantes" searchable required data={(options?.members || []).map((user) => ({ value: user.id, label: user.name || user.email }))} value={form.participantIds} onChange={(participantIds) => setForm({ ...form, participantIds: [...new Set([...participantIds, form.responsibleId].filter(Boolean))] })} />
      <TagsInput label="Convidados externos" description="Digite o e-mail e pressione Enter. Convites são enviados pelo Google Agenda do organizador." placeholder="nome@empresa.com" value={form.externalEmails} onChange={(externalEmails) => setForm({ ...form, externalEmails })} splitChars={[",", ";", " "]} maxTags={100} />
      <Checkbox label="Gerar link do Google Meet automaticamente" checked={form.generateMeet} onChange={(event) => setForm({ ...form, generateMeet: event.currentTarget.checked })} disabled={editing && Boolean(meeting?.meetLink)} />
      <Checkbox label="Receber gravação e transcrição pelo Fathom" checked={form.fathomEnabled} onChange={event=>setForm({...form,fathomEnabled:event.currentTarget.checked})}/>
      {form.fathomEnabled&&<Text size="sm" c="dimmed">Habilite também a captura desta chamada no Fathom. A opção do Hub controla a importação; ela não liga nem desliga a gravação no Fathom. Sem esta opção, o relatório usa somente as notas e atividades do Hub.</Text>}
      {(form.generateMeet || form.externalEmails.length > 0) && !selectedOrganizerConnected && <Alert color="orange">Conecte a agenda Google do organizador em Minha agenda para gerar o Meet e enviar convites externos. A reunião pode ser salva no Hub enquanto isso.</Alert>}
      <TextInput label="Local ou link da chamada" value={form.location} maxLength={1000} onChange={(event) => setForm({ ...form, location: event.currentTarget.value })} />
      <Textarea label="Pauta" value={form.agenda} autosize minRows={3} maxLength={20000} onChange={(event) => setForm({ ...form, agenda: event.currentTarget.value })} /><Textarea label="Ata / notas gerais" value={form.notes} autosize minRows={3} maxLength={30000} onChange={(event) => setForm({ ...form, notes: event.currentTarget.value })} />
      {editing && meeting && <Select label="Situação" allowDeselect={false} data={Object.entries(meetingStatus).map(([value, label]) => ({ value, label }))} value={form.status} onChange={(status) => setForm({ ...form, status: status || "SCHEDULED" })} />}
      <Button loading={busy} disabled={!form.title.trim() || !form.responsibleId || !form.participantIds.length || Boolean(recurrenceCheck.error)} onClick={()=>{if(editing&&meeting?.recurrenceData)setEditScopeOpen(true);else saveMeetingForm("single");}}>{!editing && recurrence.frequency !== "NONE" && !recurrenceCheck.error ? `Criar ${recurrenceCheck.dates.length} reuniões e atualizar agendas` : "Salvar reunião e atualizar agendas"}</Button>
    </Stack></Modal>
    <MeetingEditScopeDialog opened={ownerScopeOpen} busy={busy} onClose={()=>setOwnerScopeOpen(false)} onSelect={saveResponsible}/>
    <MeetingEditScopeDialog opened={editScopeOpen} busy={busy} onClose={()=>setEditScopeOpen(false)} onSelect={saveMeetingForm}/>
    <Modal opened={responsibleOpen} onClose={()=>!busy&&setResponsibleOpen(false)} title="Alterar responsável pela reunião" centered><Stack>
      <Text size="sm" c="dimmed">O novo responsável poderá atribuir e acompanhar atividades de todos os participantes desta reunião. Ao salvar uma reunião recorrente, escolha entre esta ocorrência e as próximas.</Text>
      <Select label="Novo responsável" required searchable allowDeselect={false} data={(options?.members||[]).map(user=>({value:user.id,label:user.name||user.email}))} value={newResponsible} onChange={setNewResponsible}/>
      <Group justify="flex-end"><Button variant="default" disabled={busy} onClick={()=>setResponsibleOpen(false)}>Cancelar</Button><Button loading={busy} disabled={!newResponsible||!canManage||!editable} onClick={()=>{if(meeting?.recurrenceData)setOwnerScopeOpen(true);else saveResponsible('single');}}>Salvar responsável</Button></Group>
    </Stack></Modal>
    <Modal opened={actionModal} onClose={() => !busy && setActionModal(false)} title={editingAction ? "Editar entrega" : "Nova entrega"}><Stack>
      <TextInput label="O que será entregue?" required value={task.title} maxLength={300} onChange={(event) => setTask({ ...task, title: event.currentTarget.value })} /><Textarea label="Critério de conclusão / detalhes" value={task.description} maxLength={5000} onChange={(event) => setTask({ ...task, description: event.currentTarget.value })} />
      <Select label="Responsável" required searchable data={(meeting?.participants || []).filter((item) => canManage || item.userId === options?.userId).map(({ user }) => ({ value: user.id, label: user.name || user.email }))} value={task.responsibleId} onChange={(responsibleId) => setTask({ ...task, responsibleId: responsibleId || "" })} /><TextInput type="datetime-local" label="Prazo · Brasília" required value={task.dueAt} onChange={(event) => setTask({ ...task, dueAt: event.currentTarget.value })} />
      <Button loading={busy} disabled={!task.title.trim() || !task.responsibleId || !task.dueAt} onClick={() => meeting && void run(async () => { await meetingRequest("/api/meetings/actions", jsonRequest(editingAction ? "PATCH" : "POST", { ...task, dueAt: inputToIso(task.dueAt), meetingId: meeting.id, ...(editingAction ? { id: editingAction.id, revision: editingAction.revision } : {}) })); setActionModal(false); await openMeeting(meeting.id); await loadList(); })}>Salvar entrega na agenda</Button>
    </Stack></Modal>
  </div>;
}
