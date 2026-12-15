"use client";
import {useWhatsAppRealtime} from "@/modules/whatsapp/realtime";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {applyMessageMutation,type MessageMutation} from "@/modules/whatsapp/message-edit";
import {WhatsAppSidebarSection} from "@/modules/whatsapp/sidebar-section";
import {AutomaticDraftReview} from "@/modules/whatsapp/automatic-draft-review";
import {ComposerEmojiPicker} from "@/modules/whatsapp/emoji-picker";
import {insertComposerText,type ComposerSelection} from "@/modules/whatsapp/composer-text";
import { useUsageClient } from "@/modules/usage/client-context";
import {WhatsAppTransferBatchDialog} from "@/modules/whatsapp/transfer-batch-dialog";
import {PaymentRequestsPanel} from "@/modules/whatsapp/payment-requests-panel";
import {MentionPicker} from "@/modules/whatsapp/mention-picker";

import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Menu,
  Select,
  Text,
  Textarea,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconX,
  IconDotsVertical,
  IconSettings,
  IconStar,
  IconPlayerPlay,
  IconMessagePlus,
  IconMaximize,
  IconMinimize,
  IconBrandWhatsapp,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconChevronDown,
  IconArrowRight,
  IconRefresh,
  IconChartBar,
  IconCheck,
  IconInbox,
  IconMessageCircle,
  IconSearch,
  IconSend,
  IconUsers,
  IconNotes,
  IconLock,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatInfoDrawer } from "@/modules/whatsapp/chat-info-drawer";
import { WhatsAppDirectory } from "@/modules/whatsapp/directory-panel";
import { WhatsAppManagement } from "./management";
import { WhatsAppClosedGroupsAudit } from "@/modules/whatsapp/closed-groups-audit";
import { WhatsAppDepartmentsManager } from "@/modules/whatsapp/departments-manager";
import { WhatsAppMonitoring } from "./monitoring";
import { UazapiConnection } from "@/modules/whatsapp/uazapi-connection";
import { ConversationRequests } from "@/modules/whatsapp/conversation-requests";
import { mergeChatMessages } from "@/modules/whatsapp/message-pages";
import { ChatAvatar } from "@/modules/whatsapp/chat-avatar";
import {WhatsAppAttachmentSender} from "@/modules/whatsapp/attachment-sender";
import type {QuotedMessage} from "@/modules/whatsapp/quote-core";
import {QuotedMessagePreview} from "@/modules/whatsapp/quoted-message";
import { ChatMessages } from "@/modules/whatsapp/chat-messages";
import { WhatsAppTransferDialog } from "@/modules/whatsapp/transfer-dialog";
import { WhatsAppNotificationToggle } from "@/modules/whatsapp/notification-toggle";
import { WhatsAppQuickReplies } from "@/modules/whatsapp/quick-replies";
import { WhatsAppSurveySettings } from "@/modules/whatsapp/survey-panel";
import { WhatsAppOperationStart } from "@/modules/whatsapp/operation-start-dialog";
import { WhatsAppFinalizeDialog } from "@/modules/whatsapp/finalize-dialog";
import { WhatsAppFinalizeConfirmation } from "@/modules/whatsapp/finalize-confirmation";
import { SaveWhatsAppContact } from "@/modules/whatsapp/save-contact";
import { inboxFacets, matchesInboxFilters, searchInboxFilters, type InboxKind, type InboxStatus, type InboxView } from "@/modules/whatsapp/inbox-filters";
import styles from "./whatsapp.module.css";

type View = InboxView;
type Section = "INBOX" | "MONITORING" | "MANAGEMENT" | "DIRECTORY";

type Bootstrap = {
  realtimeTopic?:string;
  accountKey: string | null;
  mode: string;
  currentUser: { id: string; name: string | null; email: string };
  canManage: boolean;
  canViewManagement: boolean;
  canEdit: boolean;
  canConfigureConnection: boolean;
  clients: Array<{
    id: string;
    name: string;
    document: string | null;
    operationLeaderId: string | null;
    payableResponsibleId: string | null;
    receivableResponsibleId: string | null;
    generalResponsibleId: string | null;
    contaAzulConnection: {
      status: string;
      active: boolean;
      externalTenantName: string | null;
    } | null;
  }>;
  members: Array<{ id: string; name: string | null; email: string; role: string; canAttend: boolean }>;
};

type Ticket = {
  unreadCount?: number;
  id: string;
  subject: string;
  senderName: string | null;
  senderEmail: string;
  snippet: string | null;
  status: string;
  routingArea: string;
  whatsappDepartmentId?:string|null;
  whatsappDepartmentName?:string|null;
  routingReason: string | null;
  assignedAt: string | null;
  receivedAt: string;
  resolvedAt: string | null;
  firstResponseAt: string | null;
  lastMessageAt: string;
  lastDirection: string | null;
  channel: { kind: "CONTACT" | "GROUP"; externalId: string };
  client: { id: string; name: string } | null;
  assignedTo: { id: string; name: string | null; email: string } | null;
  _count: { messages: number };
};

type TicketDetail = Omit<Ticket, "lastDirection" | "channel" | "_count"> & {
  source: string;
  client: {
    id: string;
    name: string;
    document: string | null;
    contaAzulConnection: {
      status: string;
      active: boolean;
      externalTenantName: string | null;
    } | null;
  } | null;
  hasOlderMessages?: boolean;
  updatedAt?: string;
  messages: Array<{
    id: string;
    sourceTicketId?: string;
    clientRequestId?:string|null;
    reconciledEchoId?:string|null;
    direction: "INBOUND" | "OUTBOUND" | "INTERNAL";
    fromName: string | null;
    textBody: string | null;
    receivedAt: string;
    deliveryStatus: string | null;
    replyTo?:QuotedMessage|null;
    reaction?: {emoji:string;name:string}|null;
    customerReactions?: Array<{emoji:string;name:string}>;
    attachments: Array<{
      id: string;
      name: string;
      mimeType: string | null;
      size: number | null;
    }>;
  }>;
  history: Array<{
    id: string;
    type: string;
    message: string;
    metadata: unknown;
    createdAt: string;
  }>;
};

type Stats = {
  facets?: { view: Record<InboxView, number>; kind: Record<InboxKind, number>; status: Record<InboxStatus, number> };
  general: number;
  active: number;
  mine: number;
  queue: number;
  waitingResponse: number;
  averageQueueMinutes: number;
  averageFirstResponseMinutes: number;
  averageHandlingMinutes: number;
  satisfaction: number | null;
  satisfactionResponses: number;
};
type HistorySync = { status: string; queued: number; lastError: string | null; completedAt: string | null };

const areaOptions = [
  { value: "UNKNOWN", label: "Ainda não identificado" },
  { value: "ACCOUNTS_PAYABLE", label: "Contas a pagar" },
  { value: "ACCOUNTS_RECEIVABLE", label: "Contas a receber" },
  { value: "GENERAL", label: "Atendimento geral" },
];

const statusLabels: Record<string, string> = {
  NEW: "Na fila",
  IN_PROGRESS: "Em atendimento",
  WAITING_CUSTOMER: "Aguardando cliente",
  WAITING_INTERNAL: "Aguardando resposta",
  RESOLVED: "Finalizado",
};

const ticketDateFormatter=new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
function formatDate(value:string){return ticketDateFormatter.format(new Date(value));}

async function readResponse<T>(response: Response) {
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || "Não foi possível concluir a ação.");
  return payload;
}

export default function WhatsAppPage() {
  const [batchRequests,setBatchRequests]=useState({transfer:0,finalize:0});
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const forceRefresh=useRef(false),syncWake=useRef<()=>void>(()=>{});
  useWhatsAppRealtime(bootstrap?.realtimeTopic,()=>{forceRefresh.current=true;syncWake.current();});
  const [boxesMinimized,setBoxesMinimized] = useState(false);
  const [listMinimized,setListMinimized] = useState(false);
  const [contextMinimized,setContextMinimized] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [contactInfoId, setContactInfoId] = useState<string|null>(null);
  const [section, setSection] = useState<Section>("INBOX");
  const pageRef = useRef<HTMLElement>(null);
  const [view, setView] = useState<View>("GENERAL");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [chatKind, setChatKind] = useState<InboxKind>("ALL");
  const [chatStatus, setChatStatus] = useState<InboxStatus>("OPEN");
  const [transferOpened, setTransferOpened] = useState(false);
  const [inbox, setInbox] = useState<{ tickets: Ticket[]; complete: boolean; key: string }>({ tickets: [], complete: false, key: "" });
  const [baseStats, setStats] = useState<Stats | null>(null);
  const [managementSelection, setManagementSelection] = useState<string | null>(null);
  const [preferredId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  useUsageClient(section === "INBOX" ? detail?.client?.id : null);
  const [messageSearchOpened,setMessageSearchOpened]=useState(false);
  const [closedGroupsOpened,setClosedGroupsOpened]=useState(false);
  const [departmentsOpened,setDepartmentsOpened]=useState(false);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [connectionSettingsOpened, setConnectionSettingsOpened] = useState(false);
  const [surveySettingsOpened,setSurveySettingsOpened]=useState(false),[operationStartOpened,setOperationStartOpened]=useState(false);
  const [reply, setReply] = useState("");
  const [commentMode,setCommentMode]=useState(false),[comment,setComment]=useState(""),[quickRepliesOpened,setQuickRepliesOpened]=useState(false);
  const [replyTarget,setReplyTarget]=useState<{conversationId:string;quote:QuotedMessage}|null>(null);
  const replyInput=useRef<HTMLTextAreaElement>(null);
  const [composerSelection,setComposerSelection]=useState<ComposerSelection>({start:0,end:0});
  const rememberComposerSelection=(input:HTMLTextAreaElement)=>{const start=input.selectionStart,end=input.selectionEnd;setComposerSelection(current=>current.start===start&&current.end===end?current:{start,end});};
  function insertInComposer(text:string,range=composerSelection){const result=insertComposerText(commentMode?comment:reply,text,range);if(!result)return;if(commentMode)setComment(result.value);else setReply(result.value);setComposerSelection({start:result.cursor,end:result.cursor});requestAnimationFrame(()=>{replyInput.current?.focus();replyInput.current?.setSelectionRange(result.cursor,result.cursor);});}
  const [historySync, setHistorySync] = useState<HistorySync | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const filterKey = JSON.stringify([view, chatKind, chatStatus, search.trim(), onlyUnread]);
  const currentUserId = bootstrap?.currentUser.id || "";
  const filters = useMemo(() => ({ view, kind: chatKind, status: chatStatus }), [view, chatKind, chatStatus]);
  const tickets = useMemo(() => {
    if (!inbox.complete) return inbox.key === filterKey ? inbox.tickets : [];
    const needle = search.trim().toLocaleLowerCase("pt-BR");
    return inbox.tickets.filter((ticket) => (Boolean(needle) || !onlyUnread || Boolean(ticket.unreadCount)) && matchesInboxFilters({ ...ticket, assignedToId: ticket.assignedTo?.id || null }, searchInboxFilters(search,filters), currentUserId) && (!needle || [ticket.subject, ticket.senderName, ticket.senderEmail, ticket.snippet, ticket.client?.name].some((value) => value?.toLocaleLowerCase("pt-BR").includes(needle))));
  }, [inbox, filterKey, filters, search, currentUserId, onlyUnread]);
  const stats = useMemo(() => baseStats && inbox.complete ? { ...baseStats, facets: inboxFacets(inbox.tickets.map((ticket) => ({ ...ticket, assignedToId: ticket.assignedTo?.id || null })), filters, currentUserId) } : baseStats, [baseStats, inbox, filters, currentUserId]);
  // Opening a conversation is an explicit user action. List sorting/filtering and
  // unread updates must never replace the conversation currently being read.
  const selectedId = managementSelection || preferredId;
  const selectedQuote=replyTarget?.conversationId===selectedId?replyTarget.quote:null;
  useEffect(()=>{const timer=setTimeout(()=>{setCommentMode(false);setComment("");setReplyTarget(null);},0);return()=>clearTimeout(timer);},[selectedId]);
  const selectedRef = useRef<string | null>(null);
  const sendingReply = useRef(false);
  const detailCache = useRef(new Map<string, TicketDetail>());
  const lastRevision = useRef("");
  const accountKeyRef = useRef<string | null | undefined>(undefined);
  const partialList = useRef(false);
  const ticketVersions = useRef(new Map<string,string>());
  const detailFetchedAt = useRef(new Map<string,number>());
  const warmTimer = useRef<ReturnType<typeof setTimeout>|null>(null);
  const conversationRequests = useRef(new ConversationRequests<TicketDetail>(async(id,signal)=>{
    const body=await readResponse<{ticket:TicketDetail}>(await fetch(`/api/whatsapp/${encodeURIComponent(id)}`,{cache:"no-store",signal}));return body.ticket;
  }));
  const listRequest = useRef(0), detailRequest = useRef(0);
  const [syncError, setSyncError] = useState(false);
  const connected = bootstrap?.mode === "CONNECTED";
  const onConnectionStatus = useCallback((status: string) => {
    setBootstrap((value) => value && value.mode !== status ? { ...value, mode: status } : value);
    if (status !== "CONNECTED") { setSection("INBOX"); setTransferOpened(false); setConnectionSettingsOpened(false); }
  }, []);
  useEffect(() => { selectedRef.current = selectedId; }, [selectedId]);
  useEffect(() => {
    if (!focusMode) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setFocusMode(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [focusMode]);


  const readWrites=useRef(new Set<Promise<unknown>>());
  const readMarkers = useRef(new Map<string, string>());
  const markRead = useCallback(async (id: string, messageId: string) => {
    if (messageId.startsWith("pending:") || selectedRef.current !== id || document.visibilityState !== "visible" || readMarkers.current.get(id) === messageId) return;
    readMarkers.current.set(id, messageId);
    try {
      const write=fetch('/api/whatsapp/' + encodeURIComponent(id) + '/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId }) });readWrites.current.add(write);let response:Response;try{response=await write;}finally{readWrites.current.delete(write);}
      const body = await readResponse<{ unreadCount: number }>(response);
      if(selectedRef.current!==id)return;
      listRequest.current++;
      lastRevision.current = "";
      setInbox(current => ({ ...current, tickets: current.tickets.map(ticket => ticket.id === id ? { ...ticket, unreadCount: body.unreadCount } : ticket) }));
    } catch { readMarkers.current.delete(id); }
  }, []);

  const markUnread=useCallback(async(id:string,messageId:string)=>{
    selectedRef.current=null;setSelectedId(null);setManagementSelection(null);setDetail(null);setDetailLoading(false);readMarkers.current.delete(id);
    try{await Promise.allSettled([...readWrites.current]);const response=await fetch(`/api/whatsapp/${encodeURIComponent(id)}/read`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"unread",messageId})});const body=await readResponse<{unreadCount:number}>(response);listRequest.current++;lastRevision.current="";setInbox(current=>({...current,tickets:current.tickets.map(ticket=>ticket.id===id?{...ticket,unreadCount:body.unreadCount}:ticket)}));notifications.show({color:"teal",message:"Conversa marcada como não lida para você."});}
    catch(cause){notifications.show({color:"red",message:cause instanceof Error?cause.message:"Não foi possível marcar como não lida."});}
  },[]);

  const loadList = useCallback(async () => {
    const request = ++listRequest.current;
    if (!partialList.current && !onlyUnread) {
    const snapshot = await readResponse<{ tickets: Ticket[]; stats: Stats; hasMore: boolean }>(await fetch("/api/whatsapp?view=GENERAL&kind=ALL&status=ALL&light=1", { cache: "no-store" }));
    if (request !== listRequest.current) return false;
    for (const ticket of snapshot.tickets) ticketVersions.current.set(ticket.id, (ticket as Ticket & {updatedAt?:string}).updatedAt || "");
    if (!snapshot.hasMore) {
      setInbox({ tickets: snapshot.tickets, complete: true, key: "" }); setStats(snapshot.stats); return true;
    }
    partialList.current = true;
    }
    const params = new URLSearchParams({ view, kind: chatKind, status: chatStatus, light: "1" });
    if (onlyUnread && !search.trim()) params.set("unread", "1");
    if (search.trim()) params.set("search", search.trim());
    const payload = await readResponse<{ tickets: Ticket[]; stats: Stats }>(
      await fetch(`/api/whatsapp?${params}`, { cache: "no-store" }),
    );
    if (request !== listRequest.current) return false;
    for (const ticket of payload.tickets) ticketVersions.current.set(ticket.id, (ticket as Ticket & {updatedAt?:string}).updatedAt || "");
    setInbox({ tickets: payload.tickets, complete: false, key: JSON.stringify([view, chatKind, chatStatus, search.trim(), onlyUnread]) });
    setStats(payload.stats); return true;
  }, [search, view, chatKind, chatStatus, onlyUnread]);

  const rememberDetail=useCallback((id:string,incoming:TicketDetail)=>{
    const previous=detailCache.current.get(id);
    const messages=mergeChatMessages(previous?.messages||[],incoming.messages);
    const next={...incoming,messages,hasOlderMessages:previous&&previous.messages.length>incoming.messages.length?previous.hasOlderMessages:incoming.hasOlderMessages};
    detailCache.current.delete(id);detailCache.current.set(id,next);detailFetchedAt.current.set(id,Date.now());
    if(detailCache.current.size>20){const oldest=[...detailCache.current.keys()].find(key=>key!==id&&key!==selectedRef.current);if(oldest){detailCache.current.delete(oldest);detailFetchedAt.current.delete(oldest);}}
    return next;
  },[]);
  const detailFresh=useCallback((id:string)=>{
    const cached=detailCache.current.get(id),version=ticketVersions.current.get(id);
    return Boolean(cached&&Date.now()-(detailFetchedAt.current.get(id)||0)<15000&&(!version||version===cached.updatedAt));
  },[]);
  const loadDetail = useCallback(async (id: string, silent = false) => {
    const request=++detailRequest.current,scope=accountKeyRef.current,cached=detailCache.current.get(id);
    if(cached&&selectedRef.current===id){setDetail(cached);setDetailLoading(false);if(!silent&&detailFresh(id)){conversationRequests.current.clear();return;}}
    else if(!silent)setDetailLoading(true);
    try{
      const incoming=await conversationRequests.current.load(id);
      if(request===detailRequest.current&&selectedRef.current===id&&scope===accountKeyRef.current)setDetail(rememberDetail(id,incoming));
    }catch(error){
      if(request!==detailRequest.current||scope!==accountKeyRef.current||error instanceof Error&&error.name==="AbortError")return;
      if(!silent)notifications.show({color:"red",title:"Central WhatsApp",message:error instanceof Error?error.message:"Não foi possível abrir a conversa."});
      if(silent)throw error;
    }finally{if(request===detailRequest.current)setDetailLoading(false);}
  },[rememberDetail,detailFresh]);
  const openInbox = useCallback((ticketId?: string) => {
    const id = ticketId || selectedId;
    if (ticketId) {
      setView("GENERAL"); setChatKind("ALL"); setChatStatus("ALL");
      setOnlyUnread(false); setSearch(""); setManagementSelection(ticketId);
    }
    ++detailRequest.current;
    conversationRequests.current.clear();
    selectedRef.current = id;
    setSelectedId(id);
    const cached = id ? detailCache.current.get(id) : null;
    setDetail(cached || null); setDetailLoading(Boolean(id && !cached));
    setContactInfoId(null); setMessageSearchOpened(false);
    lastRevision.current = "";
    setSection("INBOX");
    if (id) void loadDetail(id);
    requestAnimationFrame(() => pageRef.current?.scrollIntoView({ block: "start" }));
  }, [selectedId, loadDetail]);
  const changeSection = useCallback((next: Section) => {
    ++listRequest.current; ++detailRequest.current;
    if (warmTimer.current) clearTimeout(warmTimer.current);
    conversationRequests.current.clear();
    setDetailLoading(false); setContactInfoId(null); setMessageSearchOpened(false);
    setSection(next);
  }, []);
  const warmDetail=useCallback((id:string)=>{
    if(detailFresh(id))return;
    if(warmTimer.current)clearTimeout(warmTimer.current);
    warmTimer.current=setTimeout(()=>{
      const scope=accountKeyRef.current;
      const pending=conversationRequests.current.prefetch(id);
      if(pending)void pending.then(incoming=>{if(scope===accountKeyRef.current)rememberDetail(id,incoming);}).catch(()=>{});
    },120);
  },[detailFresh,rememberDetail]);
  const cancelWarm=useCallback((id:string)=>{if(warmTimer.current)clearTimeout(warmTimer.current);conversationRequests.current.cancelPrefetch(id);},[]);
  useEffect(()=>{const requests=conversationRequests.current;return()=>{if(warmTimer.current)clearTimeout(warmTimer.current);requests.clear();};},[]);

  useEffect(() => {
    fetch("/api/whatsapp/bootstrap", { cache: "no-store" })
      .then((response) => readResponse<Bootstrap>(response))
      .then(value => { accountKeyRef.current = value.accountKey; setBootstrap(value); })
      .catch((error) =>
        notifications.show({
          color: "red",
          title: "Central WhatsApp",
          message: error instanceof Error ? error.message : "Não foi possível carregar o módulo.",
        }),
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!connected || section !== "INBOX" || inbox.complete || !inbox.key) return;
    const timer = setTimeout(() => { void loadList().catch(() => setSyncError(true)); }, 0);
    return () => clearTimeout(timer);
  }, [connected, section, loadList, inbox.complete, inbox.key]);

  useEffect(() => {
    if (connected && section === "INBOX" && selectedId) {
      const timer = setTimeout(() => { void loadDetail(selectedId); }, 0);
      return () => clearTimeout(timer);
    }
  }, [connected, section, loadDetail, selectedId]);

  // Check a lightweight revision every two seconds; reload the inbox only when it changes.
  useEffect(() => {
    if (!connected || saving) return;
    let cancelled = false, busy = false;
    const controller = new AbortController();
    async function sync() {
      if (cancelled || busy || document.hidden) return;
      busy = true;
      const forced=forceRefresh.current;forceRefresh.current=false;
      try {
        const state = await readResponse<{ revision: string; mode: string; accountKey: string | null; historySync: HistorySync | null }>(await fetch("/api/whatsapp/updates", { cache: "no-store", signal: controller.signal }));
        if (cancelled) return;
        if (accountKeyRef.current !== undefined && accountKeyRef.current !== state.accountKey || state.mode !== "CONNECTED") {
          listRequest.current++; detailRequest.current++; conversationRequests.current.clear();
          detailCache.current.clear(); detailFetchedAt.current.clear(); if(warmTimer.current)clearTimeout(warmTimer.current); ticketVersions.current.clear(); readMarkers.current.clear();
          partialList.current = false; lastRevision.current = ""; selectedRef.current = null;
          setInbox({ tickets: [], complete: false, key: "" }); setStats(null); setDetail(null);
          setSelectedId(null); setManagementSelection(null); setSection("INBOX"); setReply(""); setTransferOpened(false); setContactInfoId(null);
        }
        accountKeyRef.current = state.accountKey;
        onConnectionStatus(state.mode);
        setHistorySync(state.historySync || null);
        if (state.mode !== "CONNECTED") return;
        if (lastRevision.current && lastRevision.current !== state.revision) window.dispatchEvent(new Event("fortuno:notifications-refresh"));
        if (section === "INBOX" && (forced||lastRevision.current !== state.revision)) {
          const applied=await loadList();
          if (cancelled||!applied) return;
          const currentId = selectedRef.current;
          if (currentId && (forced||detailCache.current.get(currentId)?.updatedAt !== ticketVersions.current.get(currentId))) await loadDetail(currentId, true);
          if (!cancelled) lastRevision.current = state.revision;
        }
        if (!cancelled) setSyncError(false);
      } catch { if (!cancelled) setSyncError(true); }
      finally { busy = false;if(!cancelled&&forceRefresh.current&&!document.hidden)queueMicrotask(()=>void sync()); }
    }
    syncWake.current=()=>{void sync();};
    const start = setTimeout(() => { void sync(); }, 0);
    const timer = setInterval(() => { void sync(); }, 2000);
    const resume = () => { void sync(); };
    window.addEventListener("focus", resume); document.addEventListener("visibilitychange", resume);
    return () => { cancelled = true;syncWake.current=()=>{}; controller.abort(); clearTimeout(start); clearInterval(timer); window.removeEventListener("focus", resume); document.removeEventListener("visibilitychange", resume); };
  }, [connected, section, saving, loadList, loadDetail, onConnectionStatus]);

  const clientOptions = useMemo(
    () =>
      (bootstrap?.clients || []).map((client) => ({
        value: client.id,
        label: client.document ? `${client.name} • ${client.document}` : client.name,
      })),
    [bootstrap],
  );
  const memberOptions = useMemo(
    () =>
      (bootstrap?.members || []).map((member) => ({
        value: member.id,
        label: member.name || member.email,
      })),
    [bootstrap],
  );

  const loadOlderMessages = useCallback(async () => {
    const id = selectedRef.current, previous = id ? detailCache.current.get(id) : null;
    if (!id || !previous?.messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const payload = await readResponse<{ticket:TicketDetail}>(await fetch(`/api/whatsapp/${id}?before=${encodeURIComponent(previous.messages[0].id)}`,{cache:"no-store"}));
      const current = detailCache.current.get(id) || previous;
      const next = {...current, messages:mergeChatMessages(current.messages,payload.ticket.messages),hasOlderMessages:payload.ticket.hasOlderMessages};
      detailCache.current.set(id,next);if(selectedRef.current===id)setDetail(next);
    }catch(error){notifications.show({color:"red",title:"Mensagens anteriores",message:error instanceof Error?error.message:"Não foi possível carregar o histórico."});}
    finally{setLoadingOlder(false);}
  }, [loadingOlder]);

  useEffect(() => {
    const open = (href: string) => {
      const url = new URL(href, window.location.origin);
      const id = url.pathname === "/whatsapp" ? url.searchParams.get("ticket") : null;
      if (!id) return;
      setView("GENERAL"); setChatKind("ALL"); setChatStatus("ALL"); setOnlyUnread(false); setSearch("");
      setManagementSelection(id); selectedRef.current = id; setSelectedId(id);
      setDetail(detailCache.current.get(id) || null); setDetailLoading(!detailCache.current.has(id)); setSection("INBOX");
    };
    open(window.location.href);
    const listener = (event: Event) => { const href = (event as CustomEvent<{href?: string}>).detail?.href; if (href) open(href); };
    window.addEventListener("fortuno:notification-open", listener);
    return () => window.removeEventListener("fortuno:notification-open", listener);
  }, []);

  function removeClosed(ids:string[]) {
    const closed=new Set(ids);
    ++listRequest.current; lastRevision.current="";
    setInbox(current=>({...current,tickets:current.tickets.map(ticket=>closed.has(ticket.id)?{...ticket,status:"RESOLVED",resolvedAt:new Date().toISOString()}:ticket).filter(ticket=>!(closed.has(ticket.id)&&(view!=="GENERAL"||chatStatus==="OPEN")))}));
    for(const id of ids){detailCache.current.delete(id);detailFetchedAt.current.delete(id);ticketVersions.current.delete(id);}
    if(selectedRef.current&&closed.has(selectedRef.current)){
      ++detailRequest.current;conversationRequests.current.clear();selectedRef.current=null;
      setSelectedId(null);setManagementSelection(null);setDetail(null);setDetailLoading(false);setReply("");
    }
    void loadList();
  }

  async function mutate(action: Record<string, unknown>, success: string) {
    if (!selectedId) return false;
    const id = selectedId;
    ++detailRequest.current;
    setSaving(true);
    try {
      const payload = await readResponse<{ ticket: TicketDetail;sendWarning?:string }>(
        await fetch(`/api/whatsapp/${selectedId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(action),
        }),
      );
      if(!payload.ticket)throw new Error("O chamado foi aberto, mas não foi possível carregar a conversa. Atualize a lista.");
      const previous = detailCache.current.get(id);
      const next = {...payload.ticket, messages:mergeChatMessages((previous?.messages || []).filter(message=>message.id!==action.optimisticId),payload.ticket.messages),hasOlderMessages:previous && previous.messages.length > payload.ticket.messages.length ? previous.hasOlderMessages : payload.ticket.hasOlderMessages};
      detailCache.current.set(next.id, next);
      if(action.action==="reopen"){
        detailCache.current.delete(id);rememberDetail(next.id,next);
        selectedRef.current=next.id;setSelectedId(next.id);setManagementSelection(next.id);setDetail(next);setView(next.assignedTo?.id===bootstrap?.currentUser.id?"MINE":"GENERAL");setChatKind("ALL");setChatStatus("OPEN");setOnlyUnread(false);setSearch("");
      }
      if (action.action === "finalize") removeClosed([id]);
      else { if (selectedRef.current === id) setDetail(next); void loadList(); }
      if(payload.sendWarning)notifications.show({color:"orange",title:"Aguardando confirmação do envio",message:payload.sendWarning});
      if (action.action !== "reply") notifications.show({ color: "green", title: "Tudo certo", message: success });
      return true;
    } catch (error) {
      notifications.show({
        color: "red",
        title: "Não foi possível concluir",
        message: error instanceof Error ? error.message : "Tente novamente.",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  const refreshVisibleConversation=useCallback(()=>{const id=selectedRef.current;if(id)void loadDetail(id,true).catch(()=>{});},[loadDetail]);
  const messageChanged=useCallback((update?:MessageMutation)=>{
    if(update){
      conversationRequests.current.clear();
      for(const [id,cached] of detailCache.current){const messages=applyMessageMutation(cached.messages,update);if(messages!==cached.messages)detailCache.current.set(id,{...cached,messages});}
      setDetail(current=>current?{...current,messages:applyMessageMutation(current.messages,update)}:current);
    }
    refreshVisibleConversation();
  },[refreshVisibleConversation]);
  const updateReaction=useCallback((conversationId:string,messageId:string,reaction:{emoji:string;name:string})=>{
    const previous=detailCache.current.get(conversationId);
    if(!previous)return;
    const next={...previous,messages:previous.messages.map(message=>message.id===messageId?{...message,reaction}:message)};
    detailCache.current.set(conversationId,next);
    if(selectedRef.current===conversationId)setDetail(next);
  },[]);

  const selectReply=useCallback((conversationId:string,quote:QuotedMessage)=>{
    if(selectedRef.current!==conversationId)return;
    setReplyTarget({conversationId,quote});setCommentMode(false);
    requestAnimationFrame(()=>replyInput.current?.focus());
  },[]);

  const mentionTargets=useRef<{ticketId:string;targets:Array<{phone:string;name:string}>}>({ticketId:"",targets:[]});
  async function sendReply() {
    const content = (commentMode?comment:reply).trim(), id = selectedId;
    if (!content || !id || saving || sendingReply.current) return;
    if(!commentMode&&detail?.assignedTo?.id!==bootstrap?.currentUser.id)return;
    sendingReply.current = true;
    if(commentMode)setComment("");else setReply("");
    const quote=commentMode?null:selectedQuote;
    if(!commentMode)setReplyTarget(null);
    const requestId=crypto.randomUUID(),pendingId="pending:"+requestId;
    const previous = detailCache.current.get(id) || detail;
    if (previous) {
      const optimistic: TicketDetail = {...previous, messages: [...previous.messages, {id: pendingId, clientRequestId:requestId,direction: commentMode?"INTERNAL":"OUTBOUND", fromName: bootstrap?.currentUser.name || "Você", textBody: content, receivedAt: new Date().toISOString(), deliveryStatus: commentMode?null:"accepted", replyTo:quote, attachments: []}]};
      detailCache.current.set(id, optimistic);
      setDetail(optimistic);
    }
    try {
      const sent = await mutate({ action: commentMode?"comment":"reply", content,requestId,optimisticId:pendingId,...(!commentMode&&mentionTargets.current.ticketId===id?{mentionTargets:mentionTargets.current.targets}:{}),...(!commentMode&&quote?.id?{replyToMessageId:quote.id}:{}) }, commentMode?"Comentário interno salvo.":"Resposta enviada.");
      if(sent&&!commentMode&&mentionTargets.current.ticketId===id)mentionTargets.current.targets=[];
      if (!sent) {
        const cached = detailCache.current.get(id);
        if (cached) {
          const failed = {...cached, messages: commentMode?cached.messages.filter(message=>message.id!==pendingId):cached.messages.map(message => message.id === pendingId ? {...message, deliveryStatus: "unconfirmed"} : message)};
          if(commentMode&&selectedRef.current===id)setComment(content);
          detailCache.current.set(id, failed);
          if (selectedRef.current === id) setDetail(failed);
        }
      }
    } finally { sendingReply.current = false; }
  }

  async function syncHistory() {
    setHistoryBusy(true);
    try {
      const result = await readResponse<{ sync: HistorySync | null }>(await fetch("/api/whatsapp/history", { method: "POST" }));
      setHistorySync(result.sync);
    } catch (error) { notifications.show({ color: "red", title: "Histórico do WhatsApp", message: error instanceof Error ? error.message : "Não foi possível atualizar o histórico." }); }
    finally { setHistoryBusy(false); }
  }

  // Keystrokes only update the composer; unchanged conversation rows stay cached.
  const ticketRows=useMemo(()=>(tickets.length ? (
              tickets.map((ticket) => (
                <button
                  type="button"
                  key={ticket.id}
                  data-conversation-id={ticket.id}
                  onMouseEnter={()=>warmDetail(ticket.id)} onFocus={()=>warmDetail(ticket.id)} onMouseLeave={()=>cancelWarm(ticket.id)} onBlur={()=>cancelWarm(ticket.id)}
                  className={`${styles.ticket} ${selectedId === ticket.id ? styles.ticketActive : ""}`}
                  onClick={() => { setManagementSelection(null); selectedRef.current = ticket.id; const cached = detailCache.current.get(ticket.id); setDetail(cached || null); setDetailLoading(!cached); setSelectedId(ticket.id); }}
                >
                  <ChatAvatar id={ticket.id} name={ticket.senderName || ticket.subject} group={ticket.channel.kind === "GROUP"} />
                  <div className={styles.ticketText}>
                    <Group justify="space-between" gap="xs" wrap="nowrap">
                      <Text fw={750} size="sm" truncate>{ticket.senderName || ticket.subject}</Text>
                      <Text size="xs" c="dimmed" className={styles.ticketDate}>{formatDate(ticket.lastMessageAt)}</Text>
                    </Group>
                    <Group justify="space-between" gap="xs" wrap="nowrap"><Text size="xs" c="dimmed" lineClamp={1} style={{ flex: 1 }}>{ticket.lastDirection === "OUTBOUND" ? "Você: " : ""}{ticket.snippet || "Sem mensagem"}</Text>{Boolean(ticket.unreadCount) && <Badge circle color="teal" size="lg" aria-label={`${ticket.unreadCount} mensagens não lidas`}>{ticket.unreadCount! > 99 ? "99+" : ticket.unreadCount}</Badge>}</Group>
                    <Group gap={6} mt={6} wrap="nowrap">
                      <Badge size="xs" variant="light" color={ticket.status === "RESOLVED" ? "gray" : ticket.assignedTo ? "blue" : "orange"}>
                        {statusLabels[ticket.status] || ticket.status}
                      </Badge>
                      {ticket.client && <Text size="xs" c="dimmed" truncate>{ticket.client.name}</Text>}
                    </Group>
                  </div>
                </button>
              ))
            ) : (
              <div className={styles.emptyList}>
                <IconInbox size={34} />
                <Text fw={700}>Nenhuma conversa aqui</Text>
                <Text size="sm" c="dimmed">As mensagens recebidas pelo WhatsApp aparecerão aqui.</Text>
              </div>
            )),[tickets,selectedId,warmDetail,cancelWarm]);
  const closeMessageSearch=useCallback(()=>setMessageSearchOpened(false),[]);

  if (loading) {
    return (
      <FortunoLoading variant="page" label="Carregando Central WhatsApp"/>
    );
  }

  return (
    <main ref={pageRef} data-whatsapp-section={section} className={`${styles.page} ${connected && section === "INBOX" ? styles.inboxPage : ""} ${focusMode && connected && section === "INBOX" ? styles.focusMode : ""}`}>
      <header className={styles.header}>
        <div>
          <Group gap="sm" align="center">
            <div className={styles.sectionTabs}>
              <button
                type="button"
                className={section === "INBOX" ? styles.sectionTabActive : ""}
                aria-pressed={section === "INBOX"}
                onClick={() => openInbox()}
              >
                <IconBrandWhatsapp size={18} /> Central WhatsApp
              </button>
              {bootstrap?.canViewManagement && <button
                type="button"
                className={section === "MONITORING" ? styles.sectionTabActive : ""}
                disabled={!connected}
                aria-pressed={section === "MONITORING"}
                onClick={() => changeSection("MONITORING")}
              >
                <IconChartBar size={18} /> Central de monitoramento
              </button>}
              <button type="button" className={section === "DIRECTORY" ? styles.sectionTabActive : ""} disabled={!connected} aria-pressed={section === "DIRECTORY"} onClick={() => changeSection("DIRECTORY")}><IconUsers size={18}/> Contatos e grupos</button>
              {bootstrap?.canViewManagement && <button type="button" className={section === "MANAGEMENT" ? styles.sectionTabActive : ""} aria-pressed={section === "MANAGEMENT"} onClick={() => changeSection("MANAGEMENT")}><IconUsers size={18}/> Gestão</button>}
            </div>
            {section === "INBOX" && syncError && <Text size="xs" c="orange">Reconectando atualização automática…</Text>}
            {bootstrap&&<WhatsAppNotificationToggle/>}
            {connected && historySync && ["PENDING", "RUNNING", "IMPORTING"].includes(historySync.status) && <Badge color="teal" variant="light">Sincronizando histórico…</Badge>}
            {connected && historySync?.status === "FAILED" && <Text size="xs" c="orange">Histórico pendente de atualização</Text>}
          </Group>
        </div>
        <Group gap={4} wrap="nowrap">
          {connected&&<PaymentRequestsPanel onOpenTicket={openInbox}/>}
          <Menu position="bottom-end" width={290} shadow="md" keepMounted>
            <Menu.Target>
              <ActionIcon variant="subtle" color="gray" size="lg" aria-label="Opções do WhatsApp"><IconDotsVertical size={21}/></ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>Conexão</Menu.Label>
              <Menu.Label><Badge color={connected ? "green" : "yellow"} variant="light">{connected ? "Conectado" : "WhatsApp desconectado"}</Badge></Menu.Label>
              {connected && bootstrap?.canEdit && <Menu.Item leftSection={<IconNotes size={17}/>} onClick={()=>setQuickRepliesOpened(true)}>Mensagens padrão</Menu.Item>}
              {section === "MANAGEMENT" && bootstrap?.canViewManagement && <>
                <Menu.Divider/>
                <Menu.Label>Gestão</Menu.Label>
                <Menu.Item leftSection={<IconSearch size={17}/>} onClick={()=>setClosedGroupsOpened(true)}>Verificar grupos finalizados</Menu.Item>
                {bootstrap.canEdit&&<Menu.Item leftSection={<IconUsers size={17}/>} onClick={()=>setDepartmentsOpened(true)}>Setores de atendimento</Menu.Item>}
                {connected && bootstrap.canEdit && <Menu.Item leftSection={historyBusy ? <Loader size={17}/> : <IconRefresh size={17}/>} disabled={historyBusy} onClick={()=>void syncHistory()}>Atualizar conversas</Menu.Item>}
                {bootstrap.canConfigureConnection && <Menu.Item leftSection={<IconSettings size={17}/>} onClick={()=>setConnectionSettingsOpened(true)}>Configurar WhatsApp</Menu.Item>}
                <Menu.Item leftSection={<IconStar size={17}/>} onClick={()=>setSurveySettingsOpened(true)}>Pesquisa de satisfação</Menu.Item>
                {bootstrap.canEdit && <Menu.Item leftSection={<IconPlayerPlay size={17}/>} onClick={()=>setOperationStartOpened(true)}>Preparar início da operação</Menu.Item>}
              </>}
            </Menu.Dropdown>
          </Menu>
        {connected && section === "INBOX" && <Tooltip label={focusMode ? "Restaurar visualização" : "Ampliar central"}><ActionIcon className={styles.focusToggle} size="lg" variant="subtle" aria-label={focusMode ? "Restaurar visualização" : "Ampliar central"} aria-pressed={focusMode} onClick={() => setFocusMode(value => !value)}>{focusMode ? <IconMinimize size={19}/> : <IconMaximize size={19}/>}</ActionIcon></Tooltip>}
        </Group>
      </header>
      {bootstrap?.canEdit&&<><WhatsAppTransferBatchDialog hideTrigger openRequest={batchRequests.transfer} operators={bootstrap.members} canManageDepartments={bootstrap.canViewManagement&&bootstrap.canEdit} filters={{...searchInboxFilters(search,filters),search:search.trim(),onlyUnread:!search.trim()&&onlyUnread}} onTransferred={ids=>{for(const id of ids){detailCache.current.delete(id);detailFetchedAt.current.delete(id);}void loadList();refreshVisibleConversation();}}/><WhatsAppFinalizeDialog hideTrigger openRequest={batchRequests.finalize} filters={{...searchInboxFilters(search,filters),search:search.trim(),onlyUnread:!search.trim()&&onlyUnread}} onClosed={removeClosed}/></>}

      {section === "MANAGEMENT" && bootstrap?.canViewManagement ? <WhatsAppManagement canEdit={Boolean(bootstrap.canEdit)} onOpenTicket={openInbox} /> : !connected ? <UazapiConnection compact onStatus={onConnectionStatus} /> : section === "DIRECTORY" ? <WhatsAppDirectory canEdit={Boolean(bootstrap?.canEdit)} onOpenTicket={openInbox} /> : section === "INBOX" ? (
        <section data-whatsapp-workspace className={`${styles.workspace} ${boxesMinimized ? styles.boxesMinimized : ""} ${listMinimized ? styles.listMinimized : ""}`}>
        <aside className={styles.views} aria-label="Caixas e filtros">
          <Group justify="space-between" wrap="nowrap" className={styles.panelHeading}>{!boxesMinimized&&<Text fw={800} size="xs" c="dimmed">FILTROS</Text>}<Tooltip label={boxesMinimized?"Abrir caixas":"Recolher caixas"}><ActionIcon variant="subtle" color="gray" aria-label={boxesMinimized?"Abrir caixas":"Recolher caixas"} aria-expanded={!boxesMinimized} aria-controls="whatsapp-boxes-content" onClick={()=>setBoxesMinimized(value=>!value)}>{boxesMinimized?<IconChevronRight size={17}/>:<IconChevronLeft size={17}/>}</ActionIcon></Tooltip></Group>
          {boxesMinimized&&<span className={styles.railLabel}>Caixas</span>}
          <div id="whatsapp-boxes-content" className={styles.boxesContent}>
          <WhatsAppSidebarSection title="Caixas">
            <ViewButton active={view === "GENERAL"} icon={<IconUsers size={18} />} label="Caixa geral" count={stats?.facets?.view.GENERAL ?? stats?.general ?? 0} onClick={() => setView("GENERAL")} />
            <ViewButton active={view === "MINE"} icon={<IconMessageCircle size={18} />} label="Minha caixa" count={stats?.facets?.view.MINE ?? stats?.mine ?? 0} onClick={() => { setView("MINE"); setChatStatus("OPEN"); }} />
            <ViewButton active={view === "QUEUE"} icon={<IconInbox size={18} />} label="Fila de atendimento" count={stats?.facets?.view.QUEUE ?? stats?.queue ?? 0} onClick={() => setView("QUEUE")} />
          </WhatsAppSidebarSection>
          <WhatsAppSidebarSection title="Conversas">
            <ViewButton active={chatKind === "ALL"} icon={<IconMessageCircle size={18} />} label="Todas" count={stats?.facets?.kind.ALL || 0} onClick={() => setChatKind("ALL")} />
            <ViewButton active={chatKind === "GROUP"} icon={<IconUsers size={18} />} label="Grupos" count={stats?.facets?.kind.GROUP || 0} onClick={() => setChatKind("GROUP")} />
            <ViewButton active={chatKind === "CONTACT"} icon={<IconMessageCircle size={18} />} label="Individuais" count={stats?.facets?.kind.CONTACT || 0} onClick={() => setChatKind("CONTACT")} />
          </WhatsAppSidebarSection>
          <WhatsAppSidebarSection title="Situação">
            <ViewButton active={chatStatus === "OPEN"} icon={<IconInbox size={18} />} label="Em aberto" count={stats?.facets?.status.OPEN || 0} onClick={() => setChatStatus("OPEN")} />
            <ViewButton active={chatStatus === "RESOLVED"} icon={<IconCheck size={18} />} label="Finalizadas" count={view === "MINE" ? undefined : stats?.facets?.status.RESOLVED || 0} onClick={() => { setView("GENERAL"); setChatStatus("RESOLVED"); }} />
          </WhatsAppSidebarSection></div>
        </aside>

        <div className={styles.listPanel} aria-label="Lista de conversas">
          <Group justify="space-between" wrap="nowrap" className={styles.listHeading}>{!listMinimized&&<Text fw={850} size="md">Conversas</Text>}{!listMinimized&&bootstrap?.canEdit&&<Menu position="bottom-end" withinPortal keepMounted><Menu.Target><ActionIcon variant="subtle" color="gray" aria-label="Ações da lista de conversas"><IconDotsVertical size={17}/></ActionIcon></Menu.Target><Menu.Dropdown><Menu.Item onClick={()=>setBatchRequests(current=>({...current,transfer:current.transfer+1}))}>Transferir em lote</Menu.Item><Menu.Item onClick={()=>setBatchRequests(current=>({...current,finalize:current.finalize+1}))}>Finalizar em lote</Menu.Item></Menu.Dropdown></Menu>}<Tooltip label={listMinimized?"Abrir lista de conversas":"Recolher lista de conversas"}><ActionIcon variant="subtle" color="gray" aria-label={listMinimized?"Abrir lista de conversas":"Recolher lista de conversas"} aria-expanded={!listMinimized} aria-controls="whatsapp-list-content" onClick={()=>setListMinimized(value=>!value)}>{listMinimized?<IconChevronRight size={17}/>:<IconChevronLeft size={17}/>}</ActionIcon></Tooltip></Group>
          {listMinimized&&<span className={styles.railLabel}>Conversas</span>}
          <div id="whatsapp-list-content" className={styles.listContent}>
          <div className={styles.listHeader}>
            <TextInput
              leftSection={<IconSearch size={16} />}
              placeholder="Buscar em todas as conversas"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              className={styles.search}
            />
            {search.trim()&&<Text size="xs" c="dimmed" mt={6}>Busca em todas as caixas, grupos e situações</Text>}
          <div className={styles.conversationFilters} aria-label="Filtrar conversas">
              <button type="button" aria-pressed={onlyUnread} className={onlyUnread ? styles.conversationFilterActive : undefined} onClick={() => { setSelectedId(null); setOnlyUnread(value => !value); }}>Não lidas</button>
              {([{ value: "ALL", label: "Tudo" }, { value: "GROUP", label: "Grupos" }, { value: "CONTACT", label: "Individuais" }] as const).map(item => <button type="button" key={item.value} aria-pressed={chatKind === item.value} className={chatKind === item.value ? styles.conversationFilterActive : undefined} onClick={() => setChatKind(item.value)}>{item.label}</button>)}
            </div>
          </div>
          <div className={styles.ticketList}>
            {ticketRows}
          </div></div>
        </div>

        <div className={styles.detailPanel}>
          {detailLoading ? (
            <FortunoLoading variant="panel" label="Carregando"/>
          ) : selectedId && detail?.id === selectedId ? (
            <>
              <div className={styles.detailHeader}>
                <UnstyledButton onClick={() => setContactInfoId(detail.id)} aria-label="Ver informações da conversa"><Group gap="sm" wrap="nowrap">
                <ChatAvatar id={detail.id} name={detail.senderName || detail.subject} group={detail.senderEmail.startsWith("wa-group:")} />
                <div>
                  <Group gap="xs">
                    <Text fw={850}>{detail.senderName || detail.subject}</Text>
                    <Badge size="sm" variant="light" color={detail.status === "RESOLVED" ? "gray" : "green"}>
                      {statusLabels[detail.status] || detail.status}
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed" title={detail.senderEmail.replace("wa-contact:", "+").replace("wa-group:", "Grupo: ")}>{areaOptions.find(area => area.value === detail.routingArea)?.label || "Triagem"} · {detail.assignedTo?.name || "Na fila"}</Text>
                </div>
                </Group></UnstyledButton>
                <Group gap="xs"><Tooltip label={contextMinimized?"Mostrar dados do atendimento":"Recolher dados do atendimento"}><ActionIcon variant="subtle" color="gray" aria-label={contextMinimized?"Mostrar dados do atendimento":"Recolher dados do atendimento"} aria-expanded={!contextMinimized} aria-controls="whatsapp-context" onClick={()=>setContextMinimized(value=>!value)}>{contextMinimized?<IconChevronDown size={17}/>:<IconChevronUp size={17}/>}</ActionIcon></Tooltip>
                {bootstrap?.canEdit&&/^wa-contact:\d+$/.test(detail.senderEmail)&&<SaveWhatsAppContact key={detail.id} compact ticketId={detail.id} initialName={detail.senderName||""} initialNumber={detail.senderEmail.slice(11)} onSaved={()=>{void loadList();}}/>}
                  <Tooltip label="Pesquisar na conversa"><ActionIcon variant="subtle" aria-label="Pesquisar na conversa" onClick={()=>setMessageSearchOpened(true)}><IconSearch size={19}/></ActionIcon></Tooltip>
                  {detail.status !== "RESOLVED" && bootstrap?.canEdit && <Button size="xs" color="teal" variant="light" leftSection={<IconArrowRight size={15} />} disabled={saving || Boolean(detail.assignedTo && detail.assignedTo.id !== bootstrap.currentUser.id && !bootstrap.canManage)} onClick={() => setTransferOpened(true)}>Transferir</Button>}
                  {bootstrap?.canEdit && detail.status !== "RESOLVED" && detail.assignedTo?.id!==bootstrap.currentUser.id && (!detail.assignedTo||bootstrap.canManage) && (
                    <Button size="xs" variant="light" loading={saving} onClick={() => mutate({ action: "assign" }, "Atendimento assumido.")}>Assumir</Button>
                  )}
                  {detail.status !== "RESOLVED" && (
                    <WhatsAppFinalizeConfirmation key={detail.id} name={detail.senderName || detail.subject} saving={saving} onConfirm={() => mutate({ action: "finalize" }, "Atendimento finalizado.")} />
                  )}
                </Group>
              </div>

              <div id="whatsapp-context" className={styles.contextBar} hidden={contextMinimized}>
                <Select
                  label="Cliente vinculado"
                  placeholder="Selecione o cliente"
                  searchable
                  data={clientOptions}
                  value={detail.client?.id || null}
                  disabled={saving}
                  onChange={(clientId) => clientId && mutate({ action: "client", clientId }, "Cliente vinculado ao contato.")}
                />
                <Select
                  label="Assunto"
                  data={detail.whatsappDepartmentId?[...areaOptions,{value:"CUSTOM",label:detail.whatsappDepartmentName||"Setor personalizado"}]:areaOptions}
                  value={detail.whatsappDepartmentId?"CUSTOM":detail.routingArea}
                  disabled={saving || detail.status === "RESOLVED"}
                  onChange={(routingArea) => routingArea && routingArea!=="CUSTOM" && mutate({ action: "routingArea", routingArea }, "Área do atendimento atualizada.")}
                />
                  <div className={styles.contextInfo}>
                    <Text size="xs" c="dimmed">Responsável</Text>
                    <Text size="sm" fw={700}>{detail.assignedTo?.name || detail.assignedTo?.email || "Na fila"}</Text>
                  </div>
                <div className={styles.contextInfo}>
                  <Text size="xs" c="dimmed">Conta Azul</Text>
                  <Badge size="sm" color={detail.client?.contaAzulConnection?.active ? "green" : "gray"} variant="light">
                    {detail.client?.contaAzulConnection?.active ? "Conectado" : detail.client ? "Não conectado" : "Vincule o cliente"}
                  </Badge>
                </div>
              </div>

              <WhatsAppAttachmentSender key={detail.id+":"+bootstrap?.accountKey+":"+commentMode} internal={commentMode} draftText={commentMode?comment:undefined} ticketId={detail.id} recipient={detail.senderName||detail.subject} isGroup={detail.senderEmail.startsWith("wa-group:")} canSend={Boolean(bootstrap?.canEdit&&(commentMode||detail.status!=="RESOLVED"&&detail.assignedTo?.id===bootstrap.currentUser.id))} sendBusy={saving} blockedReason={!bootstrap?.canEdit?"Seu perfil não permite enviar anexos.":"Assuma este chamado para enviar anexos."} replyTo={selectedQuote} onSent={()=>{if(commentMode)setComment("");setReplyTarget(null);if(selectedRef.current===detail.id)void loadDetail(detail.id,true);void loadList();}}>{(attachmentButton,mediaBusy)=><>
              <ChatMessages onUnread={markUnread} group={detail.senderEmail.startsWith("wa-group:")} searchOpened={messageSearchOpened} onCloseSearch={closeMessageSearch} clientId={detail.client?.id} clientName={detail.client?.name} onChanged={messageChanged} conversationId={detail.id} messages={detail.messages} senderName={detail.senderName || "Cliente"} hasOlder={detail.hasOlderMessages} loadingOlder={loadingOlder} onLoadOlder={loadOlderMessages} onRead={markRead} canReact={Boolean(bootstrap?.canEdit&&detail.status!=="RESOLVED"&&detail.assignedTo?.id===bootstrap.currentUser.id)} onReaction={updateReaction} canReply={Boolean(bootstrap?.canEdit&&detail.status!=="RESOLVED")} onReply={selectReply} />

              {selectedQuote&&!commentMode&&<div className={styles.replyComposerBar}><div><Text size="xs" c="dimmed" mb={3}>Respondendo à mensagem</Text><QuotedMessagePreview quote={selectedQuote}/></div><ActionIcon variant="subtle" color="gray" aria-label="Cancelar resposta à mensagem" onClick={()=>setReplyTarget(null)}><IconX size={17}/></ActionIcon></div>}
              {(detail.status !== "RESOLVED"||commentMode) ? (
                <div className={`${styles.composer} ${commentMode?styles.commentComposer:""}`}>
                  <div className={styles.composerTools}>{attachmentButton}{!commentMode&&detail.senderEmail.startsWith("wa-group:")&&detail.assignedTo?.id===bootstrap?.currentUser.id&&<MentionPicker key={detail.id} ticketId={detail.id} value={reply} selection={composerSelection} onInsert={insertInComposer} onMention={target=>{if(mentionTargets.current.ticketId!==detail.id)mentionTargets.current={ticketId:detail.id,targets:[]};mentionTargets.current.targets=[...mentionTargets.current.targets.filter(row=>row.name!==target.name),target].slice(-50);}}/>}<ComposerEmojiPicker onInsert={emoji=>insertInComposer(emoji)} disabled={Boolean(mediaBusy||saving||!bootstrap?.canEdit||(!commentMode&&detail.assignedTo?.id!==bootstrap?.currentUser.id))}/><Tooltip label="Mensagens padrão"><ActionIcon variant="subtle" aria-label="Abrir mensagens padrão" disabled={!bootstrap?.canEdit} onClick={()=>setQuickRepliesOpened(true)}><IconNotes size={19}/></ActionIcon></Tooltip><Tooltip label={commentMode?"Voltar a responder ao cliente":"Adicionar comentário interno"}><ActionIcon variant={commentMode?"light":"subtle"} color={commentMode?"yellow":"gray"} aria-label={commentMode?"Voltar a responder ao cliente":"Adicionar comentário interno"} aria-pressed={commentMode} disabled={saving||mediaBusy||!bootstrap?.canEdit} onClick={()=>{setReplyTarget(null);setCommentMode(v=>!v);}}><IconLock size={18}/></ActionIcon></Tooltip></div>
                  <Textarea
                    ref={replyInput}
                    spellCheck
                    lang="pt-BR"
                    autosize
                    minRows={1}
                    maxRows={5}
                    aria-label={commentMode?"Comentário interno":"Mensagem para o cliente"}
                    description={commentMode?"Comentário interno · somente a equipe vê · não enviado ao cliente":detail.assignedTo?.id!==bootstrap?.currentUser.id?"Somente leitura · use o cadeado para adicionar um comentário interno":undefined}
                    placeholder={commentMode?"Escreva um comentário para a equipe...":detail.assignedTo?.id===bootstrap?.currentUser.id?"Escreva uma resposta...":"Assuma o chamado para responder ao cliente"}
                    value={commentMode?comment:reply}
                    maxLength={5000}
                    disabled={mediaBusy||!bootstrap?.canEdit||(!commentMode&&detail.assignedTo?.id!==bootstrap.currentUser.id)}
                    onSelect={event=>rememberComposerSelection(event.currentTarget)}
                    onChange={(event) => {rememberComposerSelection(event.currentTarget);if(commentMode)setComment(event.currentTarget.value);else setReply(event.currentTarget.value);}}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        sendReply();
                      }
                    }}
                  />
                  <Tooltip label={commentMode?"Salvar comentário interno":"Enviar resposta"}>
                    <ActionIcon aria-label={commentMode?"Salvar comentário interno":"Enviar resposta"} size={44} radius="xl" color={commentMode?"yellow":"green"} loading={saving||mediaBusy} disabled={mediaBusy||!(commentMode?comment:reply).trim()||!bootstrap?.canEdit||(!commentMode&&detail.assignedTo?.id!==bootstrap.currentUser.id)} onClick={sendReply}>
                      <IconSend size={19} />
                    </ActionIcon>
                  </Tooltip>
                  <AutomaticDraftReview key={`${detail.id}:${commentMode}`} text={commentMode?comment:reply} disabled={Boolean(mediaBusy||saving||!bootstrap?.canEdit||(!commentMode&&detail.assignedTo?.id!==bootstrap?.currentUser.id))} onApply={value=>{if(commentMode)setComment(value);else setReply(value);replyInput.current?.focus();}}/>
                </div>
              ) : (
                <div className={styles.resolvedBar}>
                  <Text size="sm" fw={700}>Atendimento finalizado</Text>
                  {bootstrap?.canEdit&&<Button size="sm" color="teal" leftSection={<IconMessagePlus size={17}/>} loading={saving} onClick={()=>void mutate({action:"reopen"},"Chamado aberto.")}>Abrir chamado</Button>}
                  {bootstrap?.canEdit&&<Button variant="subtle" size="xs" leftSection={<IconLock size={15}/>} onClick={()=>setCommentMode(true)}>Comentário interno</Button>}

                </div>
              )}
              </>}</WhatsAppAttachmentSender>
            </>
          ) : (
            <div className={styles.detailEmpty}>
              <IconBrandWhatsapp size={42} />
              <Text fw={800}>Selecione uma conversa</Text>
              <Text size="sm" c="dimmed">Os dados do cliente e o histórico aparecerão aqui.</Text>
            </div>
          )}
        </div>
        </section>
      ) : (
        bootstrap?.canViewManagement && <WhatsAppMonitoring
          key={"monitoring:" + bootstrap.accountKey}
          canEdit={bootstrap.canEdit}
          onClosed={removeClosed}
          clients={clientOptions}
          members={memberOptions}
         onOpenTicket={openInbox}
        />
      )}

      {contactInfoId && detail?.id === contactInfoId && selectedId === contactInfoId && <ChatInfoDrawer key={contactInfoId} id={contactInfoId} name={detail.senderName || detail.subject} group={detail.senderEmail.startsWith("wa-group:")} onClose={() => setContactInfoId(null)}/>}
      {connected && bootstrap && <WhatsAppQuickReplies key={"quick-replies:" + bootstrap.accountKey} opened={quickRepliesOpened} onClose={()=>setQuickRepliesOpened(false)} onInsert={text=>{setCommentMode(false);setReply(text);setComposerSelection({start:text.length,end:text.length});setSection("INBOX");requestAnimationFrame(()=>{replyInput.current?.focus();replyInput.current?.setSelectionRange(text.length,text.length);});}} onSent={()=>{void loadList();}} scope={bootstrap.currentUser.id+":"+bootstrap.accountKey} canEdit={bootstrap.canEdit} canInsert={Boolean(detail?.id===selectedId&&detail?.status!=="RESOLVED"&&detail?.assignedTo?.id===bootstrap.currentUser.id)}/>}
      {connected && detail?.id === selectedId && bootstrap && <WhatsAppTransferDialog key={detail.id + String(transferOpened)} opened={transferOpened} onClose={() => setTransferOpened(false)} onTransfer={(data) => mutate(data, "Atendimento transferido com histórico.")} operators={bootstrap.members} departmentId={detail.whatsappDepartmentId} departmentName={detail.whatsappDepartmentName} canManageDepartments={bootstrap.canViewManagement&&bootstrap.canEdit} routingArea={detail.routingArea as "ACCOUNTS_PAYABLE" | "ACCOUNTS_RECEIVABLE" | "GENERAL" | "UNKNOWN"} saving={saving} />}

      {bootstrap?.canViewManagement&&<WhatsAppClosedGroupsAudit opened={closedGroupsOpened} onClose={()=>setClosedGroupsOpened(false)}/>}
      {bootstrap?.canViewManagement&&bootstrap.canEdit&&<WhatsAppDepartmentsManager opened={departmentsOpened} onClose={()=>setDepartmentsOpened(false)}/>}
      {bootstrap?.canViewManagement&&<WhatsAppSurveySettings opened={surveySettingsOpened} onClose={()=>setSurveySettingsOpened(false)} canEdit={bootstrap.canEdit}/>}
      {bootstrap?.canViewManagement&&bootstrap.canEdit&&<WhatsAppOperationStart opened={operationStartOpened} onClose={()=>setOperationStartOpened(false)}/>}
      <Modal opened={connectionSettingsOpened && connected} onClose={() => setConnectionSettingsOpened(false)} title="Configuração do WhatsApp" size="xl" centered><UazapiConnection onStatus={onConnectionStatus} /></Modal>

    </main>
  );
}

function ViewButton({ active, icon, label, count, onClick }: { active: boolean; icon: React.ReactNode; label: string; count?: number; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} className={`${styles.viewButton} ${active ? styles.viewActive : ""}`} onClick={onClick}>
      <span>{icon}{label}</span>{count!==undefined&&<Badge size="sm" title={String(count)} variant={active ? "filled" : "light"}>{count > 999 ? new Intl.NumberFormat("pt-BR",{notation:"compact",maximumFractionDigits:1}).format(count) : count}</Badge>}
    </button>
  );
}
