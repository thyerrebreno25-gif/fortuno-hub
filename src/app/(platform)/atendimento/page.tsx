"use client";
import {EmailCompose} from "@/modules/atendimento/components/email-compose";
import {ClientPortfolioControls} from "@/modules/atendimento/components/client-portfolio-controls";
import {isMyEmailClient,toggleEmailClient,type ClientPortfolio} from "@/modules/atendimento/client-portfolio";
import {emailBoxes,type EmailBox} from "@/modules/atendimento/email-boxes";
import {EmailListItem,type EmailListTicket} from "@/modules/atendimento/components/email-list-item";
import {EMAIL_DRAG_TYPE,draggedEmailIds,parseDraggedEmails,pruneEmailSelection,type MailboxAction} from "@/modules/atendimento/email-selection";
import {emailNavigation,emailQueryKey,type EmailNavigationTarget} from "@/modules/atendimento/email-navigation";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {createEmailReadQueue} from "@/modules/atendimento/read-queue";
import {newestInboundCursor,emailIsUnread} from "@/modules/atendimento/read-cursor";
import {readMailboxResponse} from "@/modules/atendimento/mailbox-response";
import {deleteArchivedMailbox,ArchiveDeletionError,type ArchiveDeletionProgress} from "@/modules/atendimento/delete-archived-mailbox";
import { useUsageClient } from "@/modules/usage/client-context";
import { EmailAnalyticsPanel } from "@/modules/atendimento/components/email-analytics-panel";

import {
  ActionIcon,
  Checkbox,
  Menu,
  Tooltip,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Pagination,
  ScrollArea,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
} from "@mantine/core";
import {
  IconPencil,
  IconSend,
  IconCircleCheck,
  IconClock,
  IconInbox,
  IconMail,
  IconSearch,
  IconTrash,
  IconChevronDown,
  IconBuilding,
  IconRefresh,
  IconDotsVertical,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconChartBar,
  IconUsers,
  IconArchive,
  IconRestore,
  IconBan,
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
} from "@tabler/icons-react";
import {
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
} from "react";
import {EmailTriageManager} from "@/modules/atendimento/components/email-triage-manager";
import { GmailConnectionCard } from "@/modules/atendimento/components/gmail-connection-card";
import { EmailTicketDrawer } from "@/modules/atendimento/components/email-ticket-drawer";
import styles from "./atendimento.module.css";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Shared legacy payload shape used by the email drawer.
type Any = Record<string, any>;

const views = [
  ["GENERAL", "Caixa de entrada", "general", IconInbox],
  ["SENT", "Enviados", "sent", IconSend],
  ["WAITING", "Aguardando", "waiting", IconClock],
  ["RESOLVED", "Concluídos", "resolved", IconCircleCheck],
  ["SPAM", "Spam", "spam", IconTrash],
  ["ARCHIVED", "Arquivados", "archived", IconArchive],
  ["TRASH", "Lixeira", "trash", IconTrash],
] as const;

export default function AtendimentoPage() {
  const [triageOpen,setTriageOpen]=useState(false);
  const [composeOpen,setComposeOpen]=useState(false);
  const [checkedIds,setCheckedIds]=useState<string[]>([]);
  const [sectorAssignment,setSectorAssignment]=useState<string[]|null>(null);
  const [assignmentArea,setAssignmentArea]=useState<string|null>("ACCOUNTS_PAYABLE");
  const [clientAssignment,setClientAssignment]=useState<string[]|null>(null);
  const [assignmentClient,setAssignmentClient]=useState<string|null>(null);
  const [dropClientId,setDropClientId]=useState<string|null>(null);
  const batchBusy=useRef(false);
  const [bootstrap, setBootstrap] = useState<Any | null>(null);
  const [tickets, setTickets] = useState<Array<Any & {id:string}>>([]);
  const [loadedQueryKey,setLoadedQueryKey]=useState("");
  const [stats, setStats] = useState<Any>({});
  const [view, setView] = useState("GENERAL");
  const [emailArea,setEmailArea]=useState<EmailBox|null>(null);
  const [boxCounts,setBoxCounts]=useState<Record<string,Record<string,number>>>({});
  const [clientId, setClientId] = useState<string | null>(null);
  const [clientCounts, setClientCounts] = useState<Record<string, number>>({});
  const [page, setPage] = useState(1), [total, setTotal] = useState(0);
  const [analyticsOpen, setAnalyticsOpen] = useState(false), [connectionOpen, setConnectionOpen] = useState(false);
  const [enqueueRead] = useState(() => createEmailReadQueue());
  const [markingUnread, setMarkingUnread] = useState(false);
  const listSequence = useRef(0);
  const invalidateList = useCallback(()=>{listSequence.current++;},[]);
  const detailSequence = useRef(0);
  const [navigationBusy,setNavigationBusy]=useState(false);
  const pendingNavigation=useRef<{key:string;edge:"first"|"last";sequence:number}|null>(null);
  const ticketOpener=useRef<((id:string)=>Promise<void>)|null>(null);
  const listViewport=useRef<HTMLDivElement|null>(null);
  const [portfolio,setPortfolio]=useState<"MINE"|"ALL">("MINE");
  const [clientSearchOpen,setClientSearchOpen]=useState(false);
  const [clientSearch,setClientSearch]=useState("");
  const [sidebarHidden,setSidebarHidden]=useState(false);
  const [clientsExpanded,setClientsExpanded]=useState(true);
  const [clientsMaximized,setClientsMaximized]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [syncNotice,setSyncNotice]=useState("");
  const [classifying,setClassifying]=useState(false);
  const [classificationNotice,setClassificationNotice]=useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Any | null>(null);
  useUsageClient(selected?.client?.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [archiveAction, setArchiveAction] = useState<"archive" | "restore" | "delete" | null>(null);
  const archiveBusy=useRef(false);
  const [archiveProgress,setArchiveProgress]=useState<ArchiveDeletionProgress|null>(null);
  const [archiveNotice,setArchiveNotice]=useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [note, setNote] = useState("");

  const [form, setForm] = useState({
    subject: "",
    senderName: "",
    senderEmail: "",
    recipientEmail: "",
    textBody: "",
    clientId: "",
    assignedToId: "",
    priority: "MEDIUM",
  });


  const loadBootstrap = useCallback(async () => {
    const response = await fetch("/api/atendimento/bootstrap", {
      cache: "no-store",
    });
    const body = await readMailboxResponse<Any>(response,"Não foi possível concluir a operação na Central de e-mails.");
    if (!response.ok) throw new Error(body.error || "Erro ao carregar Central.");
    setBootstrap(body);
  }, []);

  const loadTickets = useCallback(async () => {
    const request = ++listSequence.current;
    const query = new URLSearchParams({ view, page: String(page) });
    if(clientId) query.set("clientId", clientId);
    query.set("portfolio",portfolio);
    if(emailArea)query.set("box",emailArea);
    if (search.trim()) query.set("search", search.trim());

    const response = await fetch(
      `/api/atendimento?${query.toString()}`,
      { cache: "no-store" },
    );
    const body = await readMailboxResponse<Any>(response,"Não foi possível concluir a operação na Central de e-mails.");
    if (!response.ok) throw new Error(body.error || "Erro ao carregar chamados.");
    if(request !== listSequence.current) return;
    setLoadedQueryKey(emailQueryKey({view,clientId,search,page,box:emailArea,portfolio}));
    setBoxCounts(body.boxCounts||{});setTotal(body.total || 0); setClientCounts(body.clientCounts || {});
    const lastPage = Math.max(1, Math.ceil((body.total || 0) / 100)); if(page > lastPage) setPage(lastPage);
    setTickets(body.tickets || []);
    setCheckedIds(current=>pruneEmailSelection(current,body.tickets||[]));
    setStats(body.stats || {});
    const pending=pendingNavigation.current;
    if(pending&&pending.key===emailQueryKey({view,clientId,search,page,box:emailArea,portfolio})&&pending.sequence===detailSequence.current){
      pendingNavigation.current=null;
      const destination=pending.edge==="first"?body.tickets?.[0]:body.tickets?.at(-1);
      if(destination&&ticketOpener.current)await ticketOpener.current(destination.id);
      else setError("A lista de e-mails mudou. Volte à lista para escolher outra mensagem.");
      setNavigationBusy(false);
    }
  }, [view, search, clientId, page,emailArea,portfolio]);

  async function archiveMailbox(action: "archive" | "restore" | "delete") {
    if(archiveBusy.current)return;
    archiveBusy.current=true;
    setArchiveAction(null);
    setSaving(true);
    setError("");setArchiveNotice("");setArchiveProgress(null);
    try {
      if(action==="delete") {
        setArchiveProgress({deleted:0,remaining:Number(stats.archived)||0});
        const result=await deleteArchivedMailbox({confirmation:deleteConfirmation,onProgress:setArchiveProgress});
        setArchiveNotice(`${result.deleted} atendimento(s) arquivado(s) excluído(s) do Hub.`);
      } else {
        const response=await fetch("/api/atendimento/archive",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action})});
        await readMailboxResponse(response,"Falha ao atualizar a caixa.");
      }
      detailSequence.current++;setSelected(null);setSelectedId(null);
      setDeleteConfirmation("");
    } catch(cause) {
      const prefix=cause instanceof ArchiveDeletionError&&cause.confirmedDeleted?`${cause.confirmedDeleted} atendimento(s) já tiveram exclusão confirmada. `:"";
      setError(prefix+(cause instanceof Error?cause.message:"Falha ao atualizar a caixa."));
    } finally {
      try{await listLoader.current();}catch{setError(current=>current||"Não foi possível atualizar a lista. Clique em Atualizar para conferir o resultado.");}
      setArchiveProgress(null);setSaving(false);archiveBusy.current=false;
    }
  }

  useEffect(() => {
    let active = true;
    const initial = setTimeout(()=>{void loadBootstrap().catch(cause => {if(active) setError(cause instanceof Error ? cause.message : "Erro ao carregar Central.");}).finally(()=>{if(active)setLoading(false);});},0);
    return ()=>{active=false;clearTimeout(initial);};
  },[loadBootstrap]);
  useEffect(()=>{let active=true;const timer=setTimeout(()=>{void loadTickets().catch(cause=>{if(!active)return;setError(cause instanceof Error?cause.message:"Erro ao carregar chamados.");pendingNavigation.current=null;setNavigationBusy(false);});},200);return()=>{active=false;clearTimeout(timer);invalidateList();};},[loadTickets,invalidateList]);
  const listLoader = useRef(loadTickets);
  useEffect(()=>{listLoader.current=loadTickets;},[loadTickets]);
  useEffect(()=>{let busy=false;const refresh=async()=>{if(busy||archiveBusy.current||document.visibilityState!=="visible")return;busy=true;try{await fetch("/api/atendimento/gmail/sync?wait=1",{method:"POST"});await listLoader.current();}catch{}finally{busy=false;}};const timer=window.setInterval(()=>void refresh(),60000);document.addEventListener("visibilitychange",refresh);return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};},[]);

  const openTicket = useCallback(async (id: string) => {
    pendingNavigation.current=null;setNavigationBusy(false);
    const request = ++detailSequence.current;
    setSelectedId(id);
    setSelected(null);setNote("");
    setDetailLoading(true);

    try {
      const response = await fetch(`/api/atendimento/${id}`, {
        cache: "no-store",
      });
      const body = await readMailboxResponse<Any>(response,"Não foi possível concluir a operação na Central de e-mails.");
      if (!response.ok) throw new Error(body.error || "Erro ao abrir chamado.");
      if(request !== detailSequence.current) return;
      setSelected(body.ticket);
      const cursor=newestInboundCursor(body.ticket.messages||[]);
      if (cursor) void enqueueRead(id, async () => {
        const result = await fetch(`/api/atendimento/${id}/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messageId: cursor.id }) });
        const ack = await readMailboxResponse<Any>(result, "Não foi possível registrar a leitura.");
        if (!result.ok) throw Error(ack.error || "Não foi possível registrar a leitura.");
        if(!pendingNavigation.current)invalidateList();
        setTickets(current => current.map(ticket => ticket.id === id ? { ...ticket, isUnread: emailIsUnread(ticket.latestInbound || cursor, cursor) } : ticket));
      }).catch(() => setError("O e-mail abriu, mas não foi possível registrar a leitura. Abra-o novamente para tentar."));
    } catch (cause) {
      if(request === detailSequence.current)setError(
        cause instanceof Error ? cause.message : "Não foi possível abrir o chamado.",
      );
    } finally {
      if(request === detailSequence.current) setDetailLoading(false);
    }
  }, [enqueueRead, invalidateList]);
  useEffect(()=>{ticketOpener.current=openTicket;},[openTicket]);
  useEffect(()=>{
    if(!selectedId)return;
    const frame=requestAnimationFrame(()=>{
      const viewport=listViewport.current;
      const row=viewport?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      if(!viewport||!row)return;
      const bounds=viewport.getBoundingClientRect(),item=row.getBoundingClientRect();
      if(item.top<bounds.top)viewport.scrollTop-=bounds.top-item.top;
      else if(item.bottom>bounds.bottom)viewport.scrollTop+=item.bottom-bounds.bottom;
    });
    return()=>cancelAnimationFrame(frame);
  },[selectedId]);

  const closeReading=useCallback(()=>{detailSequence.current++;pendingNavigation.current=null;setNavigationBusy(false);setDetailLoading(false);setSelected(null);setSelectedId(null);setNote("");},[]);
  const markSelectedUnread=useCallback(async(targetId?:string)=>{
    const id=targetId||selectedId;
    if (!id || markingUnread) return;
    const sequence = detailSequence.current;
    setMarkingUnread(true);
    setError("");
    try {
      await enqueueRead(id, async () => {
        const response = await fetch(`/api/atendimento/${id}/read`, { method: "DELETE" });
        const result = await readMailboxResponse<Any>(response, "Não foi possível marcar como não lido.");
        if (!response.ok) throw Error(result.error || "Não foi possível marcar como não lido.");
        invalidateList();
        setTickets(current => current.map(ticket => ticket.id === id ? { ...ticket, isUnread: true } : ticket));
        if (selectedId===id && sequence === detailSequence.current) closeReading();
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível marcar como não lido.");
    } finally {
      setMarkingUnread(false);
    }
  },[selectedId,markingUnread,enqueueRead,invalidateList,closeReading]);

  async function updateTicket(action: string, payload: Any = {}) {
    if (!selectedId) return false;
    const sequence=detailSequence.current;
    const targetId=selectedId;

    setSaving(true);
    setError("");

    try {
      const sendUpdate=()=>fetch(`/api/atendimento/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const response=["client","box"].includes(action)?await enqueueRead(targetId,sendUpdate):await sendUpdate();
      const body = await readMailboxResponse<Any>(response,"Não foi possível concluir a operação na Central de e-mails.");
      if (!response.ok) throw new Error(body.error || "Erro ao atualizar chamado.");

      if(sequence===detailSequence.current){if(["client","box"].includes(action)||(action==="status"&&payload.status==="RESOLVED"))closeReading();else setSelected(body.ticket);}
      if(body.notice)setClassificationNotice(body.notice);if(body.warning)setError(body.warning);
      await loadTickets();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Não foi possível atualizar.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function createTestTicket() {
    setSaving(true);
    setError("");

    try {
      const response = await fetch("/api/atendimento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = await readMailboxResponse<Any>(response,"Não foi possível concluir a operação na Central de e-mails.");
      if (!response.ok) throw new Error(body.error || "Erro ao criar chamado.");

      setNewOpen(false);
      setForm({
        subject: "",
        senderName: "",
        senderEmail: "",
        recipientEmail: "",
        textBody: "",
        clientId: "",
        assignedToId: "",
        priority: "MEDIUM",
      });
      await loadTickets();
      await openTicket(body.ticket.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Erro ao criar chamado.");
    } finally {
      setSaving(false);
    }
  }

  const memberOptions = useMemo(
    () =>
      (bootstrap?.members || []).map((member: Any) => ({
        value: member.id,
        label: member.name || member.email,
      })),
    [bootstrap],
  );

  const clientOptions = useMemo(
    () =>
      (bootstrap?.clients || []).map((client: Any) => ({
        value: client.id,
        label: client.name,
      })),
    [bootstrap],
  );

  const visibleClients=useMemo(()=>{
    const fold=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
    const needle=fold(clientSearch.trim());
    return (bootstrap?.clients||[]).filter((client:Any)=>(portfolio==="ALL"||isMyEmailClient(client as ClientPortfolio,bootstrap?.currentUser?.id||""))&&(!needle||fold(client.name).includes(needle)));
  },[bootstrap,clientSearch,portfolio]);

  const listReady=loadedQueryKey===emailQueryKey({view,clientId,search,page,box:emailArea,portfolio});
  const navigation=emailNavigation({tickets:listReady?tickets:[],selectedId,page,total});
  const navigateEmail=(target:EmailNavigationTarget|null)=>{
    if(!target||detailLoading||navigationBusy||saving||markingUnread)return;
    if("id" in target){void openTicket(target.id);return;}
    pendingNavigation.current={key:emailQueryKey({view,clientId,search,page:target.page,box:emailArea,portfolio}),edge:target.edge,sequence:detailSequence.current};
    setCheckedIds([]);setNavigationBusy(true);invalidateList();setPage(target.page);
  };
  const chooseFolder=(value:string)=>{setCheckedIds([]);if(value===view&&page===1&&!clientId&&!emailArea){closeReading();return;}invalidateList();setClientId(null);setEmailArea(null);setView(value);setPage(1);closeReading();};
  const chooseClient=(value:string|null)=>{setCheckedIds([]);invalidateList();setClientId(toggleEmailClient(clientId,value));setEmailArea(null);setPage(1);closeReading();};
  const canEditSelected=Boolean(bootstrap?.permission?.canEdit&&(bootstrap?.currentUser?.canManage||selected?.assignedTo?.id===bootstrap?.currentUser?.id));
  const canManageMail=Boolean(bootstrap?.currentUser?.canManage);
  const canSelectTicket=(ticket:Any)=>Boolean((bootstrap?.permission?.canEdit||bootstrap?.permission?.canDelete)&&(canManageMail||ticket.assignedTo?.id===bootstrap?.currentUser?.id));
  const eligibleIds=tickets.filter(canSelectTicket).map(ticket=>ticket.id);
  const toggleEmail=useCallback((id:string,checked:boolean)=>setCheckedIds(current=>checked?current.includes(id)?current:[...current,id]:current.filter(value=>value!==id)),[]);
  const startEmailDrag=useCallback((event:DragEvent<HTMLDivElement>,id:string)=>{
    event.dataTransfer.setData(EMAIL_DRAG_TYPE,JSON.stringify(draggedEmailIds(id,checkedIds)));
    event.dataTransfer.effectAllowed="move";
  },[checkedIds]);
  const runMailboxAction=useCallback(async (action:MailboxAction,ids:string[],targetClientId?:string,targetArea?:string)=>{
    if(batchBusy.current||!ids.length)return false;
    batchBusy.current=true;setSaving(true);setError("");setArchiveNotice("");
    const sequence=detailSequence.current;
    try{
      const response=await fetch("/api/atendimento/batch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,ids,clientId:targetClientId,area:targetArea})});
      const result=await readMailboxResponse<Any>(response,"Não foi possível atualizar os e-mails.");
      if(!response.ok)throw Error(result.error||"Não foi possível atualizar os e-mails.");
      const labels:Record<MailboxAction,string>={archive:"arquivado(s)",restore:"restaurado(s) na pasta anterior",trash:"movido(s) para a Lixeira",spam:"marcado(s) como Spam",client:"vinculado(s) ao cliente",sector:"transferido(s) ao setor e marcado(s) como não lido(s)"};
      setArchiveNotice(result.count+" e-mail(s) "+labels[action]+"."+(result.relatedSpam?" Outros "+result.relatedSpam+" e-mail(s) do remetente foram para Spam.":""));
      if(result.warning)setError(result.warning);
      if(sequence===detailSequence.current&&selectedId&&ids.includes(selectedId)){detailSequence.current++;pendingNavigation.current=null;setNavigationBusy(false);setDetailLoading(false);setSelected(null);setSelectedId(null);setNote("");}
      setCheckedIds(current=>current.filter(id=>!ids.includes(id)));
      invalidateList();
      try{await listLoader.current();}catch{setError("A ação foi concluída, mas a lista não atualizou. Clique em Sincronizar agora para conferir.");}
      return true;
    }catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível atualizar os e-mails.");return false;}
    finally{batchBusy.current=false;setSaving(false);}
  },[selectedId,invalidateList]);
  const archiveEmail=useCallback((id:string)=>{void runMailboxAction("archive",[id]);},[runMailboxAction]);
  function dropOnClient(event:DragEvent<HTMLButtonElement>,targetClientId:string){
    if(!canManageMail||!bootstrap?.permission?.canEdit||saving)return;
    event.preventDefault();setDropClientId(null);
    const ids=parseDraggedEmails(event.dataTransfer.getData(EMAIL_DRAG_TYPE));
    if(!ids){setError("Não foi possível identificar os e-mails arrastados. Selecione-os novamente.");return;}
    void runMailboxAction("client",ids,targetClientId);
  }
  const folderLabel=views.find(row=>row[0]===view)?.[1]||"Caixa de entrada";
  const choosePortfolio=(value:"MINE"|"ALL")=>{if(value===portfolio&&!clientId&&!emailArea&&page===1){setClientSearch("");setCheckedIds([]);closeReading();return;}setPortfolio(value);setClientSearch("");setCheckedIds([]);invalidateList();setClientId(null);setEmailArea(null);setPage(1);closeReading();};
  const chooseArea=(value:EmailBox)=>{setCheckedIds([]);if(value===emailArea&&page===1&&view==="GENERAL"){closeReading();return;}invalidateList();setView("GENERAL");setEmailArea(value);setPage(1);closeReading();};
  const selectedClientName=clientId==="UNIDENTIFIED"?"Cliente não identificado":bootstrap?.clients?.find((client:Any)=>client.id===clientId)?.name;
  async function identifyClients(){if(classifying)return;setClassifying(true);setError("");try{const response=await fetch("/api/atendimento/routing/reprocess",{method:"POST"});const result=await readMailboxResponse<Any>(response,"Não foi possível identificar os clientes.");if(!response.ok)throw new Error(result.error||"Não foi possível identificar os clientes.");setClassificationNotice(`${result.changed} e-mail(s) reclassificado(s) entre ${result.checked} verificado(s). Vínculos revisados pela equipe foram preservados.`);await loadTickets();}catch(e){setError(e instanceof Error?e.message:"Não foi possível identificar os clientes.");}finally{setClassifying(false);}}
  async function refreshMailbox(){
    if(refreshing)return;setRefreshing(true);setError("");setSyncNotice("Consultando os e-mails atuais no Gmail…");
    try{
      const response=await fetch("/api/atendimento/gmail/sync?force=1",{method:"POST"});
      let result=await readMailboxResponse<Any>(response,"Não foi possível consultar o Gmail.");if(!response.ok)throw Error(result.error||"Não foi possível consultar o Gmail.");
      if(result.alreadyRunning){
        setSyncNotice("Já há uma sincronização em andamento. Aguardando a consulta atual…");
        for(let attempt=0;attempt<20;attempt++){
          await new Promise(resolve=>setTimeout(resolve,1500));
          const check=await fetch("/api/atendimento/gmail/status",{cache:"no-store"});const status=await readMailboxResponse<Any>(check,"Não foi possível conferir a sincronização.");
          if(check.ok&&(!status.sync?.leaseUntil||new Date(status.sync.leaseUntil).getTime()<Date.now())){
            const retry=await fetch("/api/atendimento/gmail/sync?force=1",{method:"POST"});result=await readMailboxResponse<Any>(retry,"Não foi possível consultar o Gmail.");if(!retry.ok)throw Error(result.error||"Não foi possível consultar o Gmail.");break;
          }
        }
      }
      await listLoader.current();
      setSyncNotice(result.message|| (result.alreadyRunning?"A sincronização continua em andamento; a caixa foi atualizada com o que já chegou.":result.processed?result.processed+" novo(s) e-mail(s) recebido(s).":"Caixa atualizada agora. Nenhum e-mail novo encontrado."));
    }catch(error){setSyncNotice("");setError(error instanceof Error?error.message:"Não foi possível atualizar os e-mails.");}finally{setRefreshing(false);}
  }

  if (loading) {
    return (
      <FortunoLoading variant="page" label="Carregando"/>
    );
  }

  if (!bootstrap) {
    return <Alert color="red">{error || "Central indisponível."}</Alert>;
  }


  return (
    <Stack gap="sm" className={styles.page}>
      <Modal opened={archiveAction !== null} onClose={() => setArchiveAction(null)} title={archiveAction === "delete" ? "Excluir todos os arquivados" : archiveAction === "restore" ? "Restaurar arquivados" : "Limpar caixa de e-mails"}>
        <Stack>
          <Text size="sm">{archiveAction === "delete" ? `Excluir definitivamente os ${stats.archived ?? 0} atendimentos arquivados, incluindo mensagens, anexos e histórico no Fortuno Hub. Esta ação não pode ser desfeita. Os originais no Gmail não serão alterados.` : archiveAction === "restore" ? "Os atendimentos arquivados voltarão às caixas originais." : "Os atendimentos atuais serão movidos para Arquivados e poderão ser restaurados. Os e-mails originais no Gmail não serão alterados."}</Text>
          {archiveAction === "delete" && <TextInput label="Digite EXCLUIR ARQUIVADOS para confirmar" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.currentTarget.value)} />}
          <Group justify="flex-end"><Button variant="default" onClick={() => setArchiveAction(null)}>Cancelar</Button><Button color={archiveAction === "delete" ? "red" : undefined} disabled={archiveAction === "delete" && deleteConfirmation !== "EXCLUIR ARQUIVADOS"} onClick={() => archiveAction && void archiveMailbox(archiveAction)}>{archiveAction === "delete" ? "Excluir definitivamente" : archiveAction === "restore" ? "Restaurar atendimentos" : "Arquivar atendimentos"}</Button></Group>
        </Stack>
      </Modal>
      <header className={styles.mailHeader}>
        <Group gap="sm" wrap="nowrap"><ThemeIcon size={36} radius="md" variant="light"><IconMail size={22}/></ThemeIcon><Title order={2} className={styles.mailTitle}>E-mails</Title>{bootstrap.permission?.canCreate&&<Button size="md" leftSection={<IconPencil size={19}/>} onClick={()=>setComposeOpen(true)}>Escrever</Button>}</Group>
        <TextInput className={styles.mailSearch} aria-label="Pesquisar e-mails" placeholder="Pesquisar assunto, remetente ou cliente" leftSection={<IconSearch size={18}/>} value={search} onChange={event=>{setCheckedIds([]);invalidateList();closeReading();setSearch(event.currentTarget.value);setPage(1);}} maxLength={200}/>
        <Group gap={5} wrap="nowrap">
          {bootstrap.currentUser?.canConfigureEmails&&<Tooltip label={analyticsOpen?"Voltar à caixa":"Análise de e-mails"}><ActionIcon variant={analyticsOpen?"light":"subtle"} size="lg" aria-label="Análise de e-mails" onClick={()=>setAnalyticsOpen(value=>!value)}><IconChartBar size={21}/></ActionIcon></Tooltip>}
          {bootstrap.currentUser?.canConfigureEmails&&<Menu position="bottom-end" width={255} shadow="md"><Menu.Target><ActionIcon size="lg" variant="subtle" aria-label="Opções dos e-mails"><IconDotsVertical size={21}/></ActionIcon></Menu.Target><Menu.Dropdown>
            <Menu.Item onClick={()=>setConnectionOpen(true)}>Conexão Gmail</Menu.Item>{bootstrap.currentUser?.canManage&&bootstrap.permission?.canEdit&&<Menu.Item onClick={()=>setTriageOpen(true)}>Triagem inteligente de e-mails</Menu.Item>}
            {bootstrap.currentUser?.canManage&&bootstrap.permission?.canEdit&&<Menu.Item disabled={classifying} onClick={()=>void identifyClients()}>Identificar clientes dos e-mails</Menu.Item>}
            {bootstrap.permission?.canManage&&<><Menu.Divider/><Menu.Item disabled={saving} onClick={()=>setArchiveAction(view==="ARCHIVED"?"restore":"archive")}>{view==="ARCHIVED"?"Restaurar arquivados":"Arquivar todos os e-mails"}</Menu.Item>{view==="ARCHIVED"&&<Menu.Item disabled={saving} color="red" onClick={()=>{setDeleteConfirmation("");setArchiveAction("delete");}}>Excluir todos os arquivados</Menu.Item>}</>}
            {bootstrap.permission?.canCreate&&bootstrap.currentUser?.canManage&&<><Menu.Divider/><Menu.Item onClick={()=>setNewOpen(true)}>Simular e-mail para teste</Menu.Item></>}
          </Menu.Dropdown></Menu>}
        </Group>
      </header>
      {archiveProgress&&<Alert color="blue" icon={<Loader size="xs"/>}><Text size="sm">Excluindo arquivados: {archiveProgress.deleted} confirmado(s) · {archiveProgress.remaining} restante(s). Mantenha esta página aberta até concluir.</Text></Alert>}
      {archiveNotice&&<Alert color="teal" withCloseButton onClose={()=>setArchiveNotice("")}>{archiveNotice}</Alert>}
      {classificationNotice&&<Alert color="teal" withCloseButton onClose={()=>setClassificationNotice("")}>{classificationNotice}</Alert>}
      {error&&<Alert color="red" withCloseButton onClose={()=>setError("")}>{error}</Alert>}
      <EmailCompose opened={composeOpen} onClose={()=>setComposeOpen(false)} clients={clientOptions} onSent={message=>{setArchiveNotice(message);chooseFolder("SENT");}}/>
      <EmailTriageManager opened={triageOpen} onClose={()=>setTriageOpen(false)}/><Modal opened={connectionOpen&&Boolean(bootstrap.currentUser?.canConfigureEmails)} onClose={()=>setConnectionOpen(false)} title="Conexão Gmail" size="lg"><GmailConnectionCard/></Modal>
      {analyticsOpen&&bootstrap.currentUser?.canConfigureEmails?<div className={styles.analyticsWorkspace}><EmailAnalyticsPanel clients={clientOptions}/></div>:<>
      <div className={styles.mailToolbar}>
        <Group gap={5} wrap="nowrap">
          {selectedId&&<Tooltip label="Voltar à lista de e-mails"><ActionIcon size="lg" variant="subtle" aria-label="Voltar à lista de e-mails" onClick={closeReading}><IconArrowLeft size={20}/></ActionIcon></Tooltip>}
          <Tooltip label={sidebarHidden?"Mostrar pastas e clientes":"Recolher pastas e clientes"}><ActionIcon aria-label={sidebarHidden?"Mostrar pastas e clientes":"Recolher pastas e clientes"} variant="subtle" onClick={()=>setSidebarHidden(v=>!v)}>{sidebarHidden?<IconLayoutSidebarLeftExpand size={19}/>:<IconLayoutSidebarLeftCollapse size={19}/>}</ActionIcon></Tooltip>
          <Button variant="subtle" size="compact-sm" loading={refreshing} leftSection={<IconRefresh size={16}/>} onClick={()=>void refreshMailbox()}>Sincronizar agora</Button>
          {saving&&<Loader size="xs" aria-label="Atualizando e-mails"/>}
          {syncNotice&&<Text className={styles.syncNotice} size="xs" c="dimmed" role="status">{syncNotice}</Text>}
        </Group>
        {!selectedId&&!checkedIds.length&&view!=="TRASH"&&view!=="ARCHIVED"&&bootstrap.permission?.canEdit&&<Button size="compact-sm" variant="subtle" leftSection={<IconArchive size={16}/>} disabled title="Selecione os e-mails na lista para arquivar">Arquivar selecionados</Button>}
        {checkedIds.length>0&&<Group className={styles.bulkActions} gap={5}>
          <Text size="sm" fw={650}>{checkedIds.length} selecionado(s)</Text>
          {view==="TRASH"||view==="ARCHIVED"?<Button size="compact-sm" variant="subtle" leftSection={<IconRestore size={16}/>} disabled={saving||!bootstrap.permission?.canEdit} onClick={()=>void runMailboxAction("restore",checkedIds)}>Restaurar</Button>:<Button size="compact-sm" variant="subtle" leftSection={<IconArchive size={16}/>} disabled={saving||!bootstrap.permission?.canEdit} onClick={()=>void runMailboxAction("archive",checkedIds)}>Arquivar selecionados</Button>}
          {view!=="TRASH"&&<><Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconTrash size={16}/>} disabled={saving||!bootstrap.permission?.canDelete} onClick={()=>void runMailboxAction("trash",checkedIds)}>Excluir</Button><Button size="compact-sm" variant="subtle" leftSection={<IconBan size={16}/>} disabled={saving||!bootstrap.permission?.canEdit} onClick={()=>void runMailboxAction("spam",checkedIds)}>Spam</Button><Button size="compact-sm" variant="subtle" disabled={saving||!bootstrap.permission?.canEdit} onClick={()=>setSectorAssignment([...checkedIds])}>Transferir para setor</Button>{canManageMail&&<Button size="compact-sm" variant="subtle" leftSection={<IconBuilding size={16}/>} disabled={saving||!bootstrap.permission?.canEdit} onClick={()=>{setAssignmentClient(clientId&&clientId!=="UNIDENTIFIED"?clientId:null);setClientAssignment([...checkedIds]);}}>Vincular a cliente</Button>}</>}
          <Button size="compact-sm" variant="subtle" color="gray" disabled={saving} onClick={()=>setCheckedIds([])}>Limpar seleção</Button>
        </Group>}
        {selectedId&&!checkedIds.length&&<Group className={styles.readingTools} gap={5} wrap="wrap">
          {view==="TRASH"||view==="ARCHIVED"?<Button size="compact-sm" variant="subtle" leftSection={<IconRestore size={16}/>} disabled={!selected||!canEditSelected||saving||navigationBusy} onClick={()=>void runMailboxAction("restore",[selectedId])}>Restaurar</Button>:<Button size="compact-sm" variant="subtle" leftSection={<IconArchive size={16}/>} disabled={!selected||!canEditSelected||saving||navigationBusy} onClick={()=>void runMailboxAction("archive",[selectedId])}>Arquivar</Button>}
          {view!=="TRASH"&&<Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconTrash size={16}/>} disabled={!selected||saving||navigationBusy||!bootstrap.permission?.canDelete||!canSelectTicket(selected)} onClick={()=>void runMailboxAction("trash",[selectedId])}>Excluir</Button>}
          <Button size="compact-sm" variant="subtle" leftSection={<IconMail size={16}/>} loading={markingUnread} disabled={!selected||detailLoading||saving||navigationBusy} onClick={()=>void markSelectedUnread()}>Marcar como não lido</Button>
          <Button size="compact-sm" variant="subtle" color="teal" leftSection={<IconCircleCheck size={16}/>} disabled={!selected||!canEditSelected||saving||navigationBusy||view==="TRASH"||selected.status==="RESOLVED"} onClick={()=>void updateTicket("status",{status:"RESOLVED"})}>Concluir</Button>
          <Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconBan size={16}/>} disabled={!selected||!canEditSelected||saving||navigationBusy||view==="TRASH"||selected.status==="SPAM"} onClick={()=>void updateTicket("status",{status:"SPAM"})}>Spam</Button>
          <div className={styles.readingNavigation} aria-label="Navegar pelos e-mails">
            <Text size="xs" c="dimmed" className={styles.readingPosition} role="status">{navigationBusy?"Abrindo…":navigation.position?navigation.position+" de "+total:"Fora da lista atual"}</Text>
            <Tooltip label="E-mail anterior"><ActionIcon size="lg" variant="subtle" aria-label="E-mail anterior" disabled={!navigation.previous||detailLoading||navigationBusy||saving||markingUnread} onClick={()=>navigateEmail(navigation.previous)}><IconChevronLeft size={19}/></ActionIcon></Tooltip>
            <Tooltip label="Próximo e-mail"><ActionIcon size="lg" variant="subtle" aria-label="Próximo e-mail" disabled={!navigation.next||detailLoading||navigationBusy||saving||markingUnread} onClick={()=>navigateEmail(navigation.next)}><IconChevronRight size={19}/></ActionIcon></Tooltip>
          </div>
        </Group>}
      </div>
      <div className={`${styles.outlookLayout} ${sidebarHidden?styles.sidebarHidden:""} ${selectedId?styles.hasSelection:""}`}>
        {!sidebarHidden&&<aside className={styles.mailFolders} aria-label="Pastas e clientes">
          <div hidden={clientsMaximized}><Text className={styles.folderHeading}>Pastas</Text>
          <div className={styles.folderList}>{views.map(([value,label,stat,Icon])=><button type="button" key={value} className={`${styles.folderButton} ${view===value?styles.folderActive:""}`} aria-pressed={view===value} onClick={()=>chooseFolder(value)}><Icon size={17}/><span>{label}</span><span className={styles.folderCount}>{stats[stat]??0}</span></button>)}</div></div>
          <Group gap={3} wrap="nowrap"><button type="button" className={styles.clientSectionTitle} aria-expanded={clientsExpanded} onClick={()=>setClientsExpanded(v=>!v)}><IconChevronDown size={15} style={{transform:clientsExpanded?undefined:"rotate(-90deg)"}}/><span>Clientes</span><Text size="xs" c="dimmed">{visibleClients.length}</Text></button><Tooltip label={clientsMaximized?"Mostrar pastas":"Expandir clientes para toda a lateral"}><ActionIcon variant="subtle" size="sm" aria-label={clientsMaximized?"Restaurar pastas de e-mail":"Expandir lista de clientes"} aria-pressed={clientsMaximized} onClick={()=>{setClientsMaximized(v=>!v);setClientsExpanded(true);}}><IconChevronDown size={17} style={{transform:clientsMaximized?undefined:"rotate(180deg)"}}/></ActionIcon></Tooltip></Group>
          {clientsExpanded&&<div className={styles.clientNavigation}><ClientPortfolioControls mode={portfolio} searchOpen={clientSearchOpen} search={clientSearch} onToggleSearch={()=>{if(clientSearchOpen)setClientSearch("");setClientSearchOpen(value=>!value);}} onMode={choosePortfolio} onSearch={setClientSearch}/><ScrollArea className={styles.clientScroll} type="auto" scrollbarSize={6}>{portfolio==="ALL"&&<button type="button" className={`${styles.clientButton} ${clientId==="UNIDENTIFIED"?styles.clientActive:""}`} aria-pressed={clientId==="UNIDENTIFIED"} onClick={()=>chooseClient("UNIDENTIFIED")}><IconUsers size={15}/><span>Não identificado</span><small>{clientCounts.UNIDENTIFIED||0}</small></button>}{visibleClients.map((client:Any)=><div key={client.id}><button type="button" key={client.id} title={client.name} aria-pressed={clientId===client.id} className={`${styles.clientButton} ${clientId===client.id?styles.clientActive:""}`} onDragOver={event=>{if(canManageMail&&bootstrap.permission?.canEdit&&!saving&&event.dataTransfer.types.includes(EMAIL_DRAG_TYPE)){event.preventDefault();event.dataTransfer.dropEffect="move";setDropClientId(client.id);}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDropClientId(null);}} onDrop={event=>dropOnClient(event,client.id)} data-drop-target={dropClientId===client.id} onClick={()=>chooseClient(client.id)}><IconBuilding size={15}/><span>{client.name}</span><small>{clientCounts[client.id]||0}</small><IconChevronDown size={12} style={{transform:clientId===client.id?undefined:"rotate(-90deg)"}}/></button>{clientId===client.id&&<div aria-label={`Caixas de ${client.name}`} style={{paddingLeft:16}}>{emailBoxes.map(box=><button key={box.value} type="button" className={`${styles.clientButton} ${emailArea===box.value?styles.clientActive:""}`} aria-pressed={emailArea===box.value} onClick={()=>chooseArea(box.value)}><IconInbox size={13}/><span>{box.label}</span><small>{boxCounts[client.id]?.[box.value]||0}</small></button>)}</div>}</div>)}{!visibleClients.length&&<Text size="xs" c="dimmed" p="sm">{portfolio==="MINE"&&!clientSearch?"Nenhum cliente vinculado a você. Use o globo para ver todos.":"Nenhum cliente encontrado."}</Text>}</ScrollArea></div>}
        </aside>}
        <div className={styles.mailContent} data-reading={Boolean(selectedId)}>
        <section className={styles.mailList} aria-label="Lista de e-mails" aria-busy={!listReady}>
          <div className={styles.mailListHeading}><Group gap="sm" wrap="nowrap"><Checkbox aria-label="Selecionar e-mails desta página" checked={eligibleIds.length>0&&eligibleIds.every(id=>checkedIds.includes(id))} indeterminate={checkedIds.length>0&&!eligibleIds.every(id=>checkedIds.includes(id))} disabled={!listReady||saving||!eligibleIds.length} onChange={event=>setCheckedIds(event.currentTarget.checked?eligibleIds:[])}/><div><Text fw={750} size="sm">{folderLabel}</Text><Text size="xs" c="dimmed" lineClamp={2} title={selectedClientName}>{selectedClientName||(portfolio==="MINE"?"Meus clientes":"Todos os clientes")}{emailArea?` · ${emailBoxes.find(box=>box.value===emailArea)?.label}`:""}</Text></div></Group><Group gap="sm" wrap="nowrap"><Text className={styles.mailRange} size="xs" c="dimmed">{total?((page-1)*100+1)+"–"+Math.min(page*100,total)+" de "+total:"0 e-mails"}</Text><Badge variant="light" size="sm">{total}</Badge></Group></div>
          <ScrollArea viewportRef={listViewport} className={styles.mailListScroll} type="auto" scrollbarSize={6}>{!listReady?<FortunoLoading withinPanel variant="panel" label="Atualizando e-mails"/>:!tickets.length?<Stack align="center" gap="xs" py={65} px="md"><IconInbox size={34} stroke={1.2}/><Text fw={650} size="sm">Nenhum e-mail encontrado</Text><Text size="xs" c="dimmed" ta="center">{search.trim()?"Tente outro assunto ou remetente.":"Nenhum e-mail nesta pasta para o cliente selecionado."}</Text></Stack>:tickets.map(ticket=><EmailListItem key={ticket.id} ticket={ticket as EmailListTicket} selected={selectedId===ticket.id} expanded={!selectedId} onOpen={openTicket} onMarkUnread={markSelectedUnread} unreadDisabled={markingUnread||saving} checked={checkedIds.includes(ticket.id)} onToggle={toggleEmail} selectionDisabled={saving||!canSelectTicket(ticket)} onArchive={bootstrap.permission?.canEdit&&view!=="TRASH"&&view!=="ARCHIVED"?archiveEmail:undefined} onDragStart={canManageMail&&bootstrap.permission?.canEdit&&view!=="TRASH"?startEmailDrag:undefined}/>)}</ScrollArea>
          {total>100&&<Group justify="center" className={styles.mailPagination}><Pagination total={Math.ceil(total/100)} value={page} onChange={value=>{setCheckedIds([]);invalidateList();closeReading();setPage(value);}} size="xs" siblings={0}/></Group>}
        </section>
        <div className={styles.readingPane} aria-hidden={!selectedId}>
          {selectedId?<EmailTicketDrawer key={selectedId} inline opened loading={detailLoading} ticket={selected} bootstrap={bootstrap} saving={saving} note={note} setNote={setNote} updateTicket={updateTicket} memberOptions={memberOptions} clientOptions={clientOptions} onClose={closeReading}/>:null}
        </div>
        </div>
      </div></>}

      <Modal opened={sectorAssignment!==null} onClose={()=>{if(!saving)setSectorAssignment(null);}} title="Transferir e-mails em lote" centered>
        <Stack><Text size="sm">{sectorAssignment?.length||0} e-mail(s). Cada ticket mantém seu cliente e segue para o responsável cadastrado do setor, como não lido. E-mails sem cliente precisam ser identificados primeiro.</Text><Select label="Setor de destino" value={assignmentArea} onChange={setAssignmentArea} data={[{value:"ACCOUNTS_PAYABLE",label:"A pagar"},{value:"ACCOUNTS_RECEIVABLE",label:"A receber"}]}/><Group justify="flex-end"><Button variant="default" disabled={saving} onClick={()=>setSectorAssignment(null)}>Cancelar</Button><Button loading={saving} disabled={!assignmentArea} onClick={()=>{if(sectorAssignment&&assignmentArea)void runMailboxAction("sector",sectorAssignment,undefined,assignmentArea).then(ok=>{if(ok)setSectorAssignment(null);});}}>Transferir</Button></Group></Stack>
      </Modal>
      <Modal opened={clientAssignment!==null} onClose={()=>{if(!saving)setClientAssignment(null);}} title="Vincular e-mails a um cliente" centered>
        <Stack><Text size="sm">{clientAssignment?.length||0} e-mail(s) selecionado(s). O ticket será direcionado à caixa financeira e ao responsável cadastrado do cliente.</Text><Select label="Cliente" placeholder="Escolha o cliente" searchable data={clientOptions} value={assignmentClient} onChange={setAssignmentClient}/><Group justify="flex-end"><Button variant="default" disabled={saving} onClick={()=>setClientAssignment(null)}>Cancelar</Button><Button loading={saving} disabled={!assignmentClient} onClick={()=>{if(assignmentClient&&clientAssignment)void runMailboxAction("client",clientAssignment,assignmentClient).then(ok=>{if(ok)setClientAssignment(null);});}}>Vincular ao cliente</Button></Group></Stack>
      </Modal>
      <Modal
        opened={newOpen}
        onClose={() => setNewOpen(false)}
        title="Simular novo e-mail"
        size="lg"
      >
        <Stack>
          <Alert color="blue">
            Serve apenas para testar a Central antes da conexão real com o Gmail.
          </Alert>

          <Group grow align="flex-start">
            <TextInput
              label="Nome do remetente"
              value={form.senderName}
              onChange={(event) =>
                setForm({ ...form, senderName: event.currentTarget.value })
              }
            />
            <TextInput
              label="E-mail do remetente"
              required
              value={form.senderEmail}
              onChange={(event) =>
                setForm({ ...form, senderEmail: event.currentTarget.value })
              }
            />
          </Group>

          <TextInput
            label="Assunto"
            required
            value={form.subject}
            onChange={(event) =>
              setForm({ ...form, subject: event.currentTarget.value })
            }
          />

          <Textarea
            label="Mensagem"
            required
            minRows={5}
            value={form.textBody}
            onChange={(event) =>
              setForm({ ...form, textBody: event.currentTarget.value })
            }
          />

          <Group grow align="flex-start">
            <Select
              label="Cliente opcional"
              searchable
              clearable
              data={clientOptions}
              value={form.clientId || null}
              onChange={(value) =>
                setForm({ ...form, clientId: value || "" })
              }
            />
            <Select
              label="Responsável opcional"
              searchable
              clearable
              data={memberOptions}
              value={form.assignedToId || null}
              onChange={(value) =>
                setForm({ ...form, assignedToId: value || "" })
              }
            />
          </Group>

          <Group justify="flex-end">
            <Button variant="default" onClick={() => setNewOpen(false)}>
              Cancelar
            </Button>
            <Button loading={saving} onClick={() => void createTestTicket()}>
              Criar chamado
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
