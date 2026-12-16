"use client";
import {AssistantMessageContent} from "./message-content";
import {assistantSuggestions,ASSISTANT_AREAS} from "./capabilities";
import {resolveClientMention} from "./client-resolution";
import {assistantFileIntent,explicitReaderIntent,type ReaderIntent} from "./file-intent";
import {saveAssistantHandoff} from "./file-handoff";
import {FortunoLoading} from "@/components/ui/fortuno-loading";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Menu,
  Collapse,
  Badge,
  Button,
  FileButton,
  Group,
  Loader,
  Paper,
  ScrollArea,
  Select,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  ThemeIcon,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconArchive,
  IconBrain,
  IconSettings,
  IconHistory,
  IconBuilding,
  IconFileAnalytics,
  IconMessageCirclePlus,
  IconPaperclip,
  IconSend,
  IconSparkles,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import styles from "./chat.module.css";
import { CategoryLearningPreviewCard } from "@/modules/assistant/category-learning-ui";
import type { CategoryHistoryView } from "@/modules/assistant/category-history";
import { safeNotionUrl } from "@/modules/notion/model";

type ClientOption = {
  id: string;
  name: string;
  document: string | null;
  contaAzulConnected: boolean;
};

type ConversationSummary = {
  status?:"ACTIVE"|"ARCHIVED"|"TRASH";
  id: string;
  title: string;
  clientId: string | null;
  preview: string;
  updatedAt: string;
  client?: { name: string } | null;
};

type Message = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  attachments?: Array<{ name?: string }> | null;
  metadata?: { categoryLearningPreview?: CategoryHistoryView; executionMode?: "INTERNAL" | "AI"; conversational?:boolean; toolEvents?:Array<{name:string}>;
    internalLinks?: Array<{ label: string; href: string }>; reportTitle?: string } | null;
  createdAt: string;
};

type Conversation = {
  status?:"ACTIVE"|"ARCHIVED"|"TRASH";
  id: string;
  title: string;
  clientId: string | null;
  client?: { id: string; name: string } | null;
  messages: Message[];
};

type Bootstrap = {
  configured: boolean;
  model:string;dailyAiLimit:number;
  canLearnCategories: boolean;
  currentUser: { id:string;name: string; role: string };
  clients: ClientOption[];
  conversations: ConversationSummary[];
};


function formatTime(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

async function readPayload(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Não foi possível concluir a solicitação.");
  return payload;
}

export default function AssistantChat({ embedded = false }: { embedded?: boolean }) {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [aiMode,setAiMode]=useState<"AUTO"|"AI"|"INTERNAL">("AUTO");
  const useExternalAI=aiMode!=="INTERNAL";
  const [conversationView,setConversationView]=useState("ACTIVE");
  const [contextOpened,setContextOpened]=useState(false);
  const [historyOpened,setHistoryOpened]=useState(false);
  const [readerHints,setReaderHints]=useState<Record<string,Record<string,ReaderIntent>> >({});
  const [sentFiles,setSentFiles]=useState<Record<string,File[]>>({});
  const viewport = useRef<HTMLDivElement>(null);

  const loadConversation = useCallback(async (id: string) => {
    const payload = await readPayload(await fetch(`/api/assistant/conversations/${id}`, { cache: "no-store" }));
    setConversation(payload.conversation);
  }, []);

  const createConversation = useCallback(async (clientId?: string | null) => {
    const payload = await readPayload(await fetch("/api/assistant/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: clientId || null }),
    }));
    const created: ConversationSummary = {
      ...payload.conversation,
      preview: "Conversa sem mensagens",
      client: clientId
        ? { name: bootstrap?.clients.find((client) => client.id === clientId)?.name || "Cliente" }
        : null,
    };
    setConversationView("ACTIVE");
    setConversations((current) => [created, ...current.filter(c=>c.status!=="ARCHIVED"&&c.status!=="TRASH")]);
    await loadConversation(created.id);
  }, [bootstrap?.clients, loadConversation]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await readPayload(await fetch("/api/assistant/bootstrap", { cache: "no-store" })) as Bootstrap;
        if (!active) return;
        setBootstrap(data);
        let saved="AUTO";try{saved=localStorage.getItem("fortuno.assistant.mode."+data.currentUser.id)||"AUTO";}catch{}
        setAiMode(data.configured&&["AUTO","AI","INTERNAL"].includes(saved)?saved as "AUTO"|"AI"|"INTERNAL":"INTERNAL");
        setConversations(data.conversations);
        if (data.conversations[0]) {
          await loadConversation(data.conversations[0].id);
        } else {
          const created = await readPayload(await fetch("/api/assistant/conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          }));
          if (!active) return;
          setConversations([{ ...created.conversation, preview: "Conversa sem mensagens", client: null }]);
          await loadConversation(created.conversation.id);
        }
      } catch (error) {
        notifications.show({ color: "red", title: "Assistente indisponível", message: error instanceof Error ? error.message : "Falha ao abrir o assistente." });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [loadConversation]);

  useEffect(() => {
    viewport.current?.scrollTo({ top: viewport.current.scrollHeight, behavior: "smooth" });
  }, [conversation?.messages, sending]);

  const selectedClient = useMemo(
    () => bootstrap?.clients.find((client) => client.id === conversation?.clientId) || null,
    [bootstrap?.clients, conversation?.clientId],
  );

  const closed=conversation?.status==="ARCHIVED"||conversation?.status==="TRASH";
  const master=bootstrap?.currentUser.role==="MASTER";
  const historyOptions=[{value:"ACTIVE",label:"Em aberto"},{value:"ARCHIVED",label:"Finalizadas"},...(master?[{value:"TRASH",label:"Excluídas"}]:[])];
  function chooseMode(mode:"AUTO"|"AI"|"INTERNAL"){setAiMode(mode);try{localStorage.setItem("fortuno.assistant.mode."+bootstrap?.currentUser.id,mode);}catch{}}
  async function loadView(status:string){setConversationView(status);try{const payload=await readPayload(await fetch("/api/assistant/conversations?status="+status,{cache:"no-store"}));setConversations(payload.conversations);}catch(error){notifications.show({color:"red",message:error instanceof Error?error.message:"Não foi possível carregar o histórico."});}}
  async function reopenConversation(restore=false){if(!conversation)return;try{await readPayload(await fetch("/api/assistant/conversations/"+conversation.id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(restore?{restore:true}:{status:"ACTIVE"})}));await loadConversation(conversation.id);await loadView(restore?"ARCHIVED":"ACTIVE");}catch(error){notifications.show({color:"red",message:error instanceof Error?error.message:"Não foi possível reabrir."});}}
  async function deleteHistory(){if(!conversation||!master||!window.confirm("Excluir este histórico? Ele ficará em Excluídas e poderá ser restaurado pelo Master."))return;try{await readPayload(await fetch("/api/assistant/conversations/"+conversation.id,{method:"DELETE"}));setConversation(null);await loadView(conversationView);}catch(error){notifications.show({color:"red",message:error instanceof Error?error.message:"Não foi possível excluir."});}}

  async function changeClient(clientId: string | null) {
    if (!conversation || sending||closed) return;
    try {
      await readPayload(await fetch(`/api/assistant/conversations/${conversation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      }));
      setConversation((current) => current ? { ...current, clientId } : current);
      setConversations((current) => current.map((item) => item.id === conversation.id
        ? { ...item, clientId, client: clientId ? { name: bootstrap?.clients.find((client) => client.id === clientId)?.name || "Cliente" } : null }
        : item));
    } catch (error) {
      notifications.show({ color: "red", title: "Cliente não alterado", message: error instanceof Error ? error.message : "Tente novamente." });
    }
  }

  async function archiveConversation() {
    if (!conversation || sending) return;
    if(!window.confirm("Finalizar esta conversa com a assistente? O histórico será preservado."))return;
    try {
      await readPayload(await fetch(`/api/assistant/conversations/${conversation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archive: true }),
      }));
      await loadConversation(conversation.id);
      await loadView("ACTIVE");
      notifications.show({color:"green",message:"Conversa finalizada. O histórico está em Finalizadas."});
    } catch (error) {
      notifications.show({ color: "red", title: "Conversa não arquivada", message: error instanceof Error ? error.message : "Tente novamente." });
    }
  }

  async function sendMessage(text = message,formatMessageId?:string) {
    if (!conversation || sending || closed || (!text.trim() && files.length === 0)) return;
    const form = new FormData();
    form.append("message", text.trim());
    form.append("mode",aiMode);
    if(formatMessageId)form.append("formatMessageId",formatMessageId);
    if(!formatMessageId){
      if(files.some(file=>file.size>15*1024*1024)){notifications.show({color:"red",message:"Cada arquivo deve ter até 15 MB."});return;}
      const local=files.filter(file=>Boolean(assistantFileIntent(file.name,text)));
      const remote=files.filter(file=>!local.includes(file));
      if(remote.reduce((sum,file)=>sum+file.size,0)>3.5*1024*1024){notifications.show({color:"orange",message:"Para análise no chat, anexe até 3,5 MB no total. Para arquivos maiores, informe o tipo do documento para encaminhar diretamente ao leitor."});return;}
      form.append("localFiles",JSON.stringify(local.map(({name,size,type})=>({name,size,type}))));
      remote.forEach(file=>form.append("files",file));
    }
    setSending(true);
    try {
      const payload = await readPayload(await fetch(`/api/assistant/conversations/${conversation.id}/messages`, { method: "POST", body: form }));
      if(!formatMessageId&&files.length)setSentFiles(current=>Object.fromEntries([...Object.entries(current).slice(-2),[payload.userMessage.id,[...files]]]));
      if(Array.isArray(payload.assistantMessage.metadata?.fileRoutes)){const hints:Record<string,ReaderIntent>={};for(const hint of payload.assistantMessage.metadata.fileRoutes){const route=explicitReaderIntent(hint.reader,hint.file_name);if(route)hints[hint.file_name]=route;}setReaderHints(current=>({...current,[payload.userMessage.id]:hints}));}
      // Ferramentas podem inserir cartões de revisão entre as mensagens do chat.
      await loadConversation(conversation.id);
      setConversations((current) => current.map((item) => item.id === conversation.id ? {
        ...item,
        title: item.title === "Nova conversa" ? (text.trim() || files[0]?.name || item.title).slice(0, 58) : item.title,
        ...(Object.hasOwn(payload,"clientContextId")?{clientId:payload.clientContextId,client:payload.clientContextId?{name:bootstrap?.clients.find(c=>c.id===payload.clientContextId)?.name||"Cliente"}:null}:{}),
        preview: payload.assistantMessage.content,
        updatedAt: payload.assistantMessage.createdAt,
      } : item).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()));
      setMessage("");
      setFiles([]);
    } catch (error) {
      notifications.show({ color: "red", title: "Mensagem não enviada", message: error instanceof Error ? error.message : "Tente novamente." });
    } finally {
      setSending(false);
    }
  }

  async function openReader(file:File,prompt:string,forced?:ReaderIntent){
    const intent=forced||assistantFileIntent(file.name,prompt);if(!intent)return;
    try{const id=await saveAssistantHandoff({files:[file],clientId:conversation?.clientId||null,bank:intent.bank||null,reader:intent.reader});window.location.assign(intent.href+"?assistantFile="+encodeURIComponent(id)+(conversation?.clientId?"&clientId="+encodeURIComponent(conversation.clientId):""));}
    catch{notifications.show({color:"red",message:"Não foi possível preparar o arquivo neste navegador. Anexe-o diretamente no leitor."});}
  }

  if (loading) return <FortunoLoading withinPanel={embedded} variant="panel" label="Carregando"/>;

  return (
    <div className={`${styles.page} ${embedded ? styles.embedded : ""}`}>
      <aside className={styles.history}>
        <Group justify="space-between" mb="md">
          <div>
            <Text size="xs" fw={800} c="blue" tt="uppercase" lts={1}>Fortuno Hub</Text>
            <Title order={3}>Assistente</Title>
          </div>
          <Tooltip label="Nova conversa">
            <ActionIcon size="lg" variant="light" disabled={sending} onClick={() => void createConversation(null)} aria-label="Nova conversa">
              <IconMessageCirclePlus size={20} />
            </ActionIcon>
          </Tooltip>
        </Group>
        <SegmentedControl size="xs" fullWidth mb="sm" value={conversationView} onChange={value=>void loadView(value)} data={historyOptions} disabled={sending}/>
        <ScrollArea className={styles.historyScroll}>
          <Stack gap={6}>
            {conversations.map((item) => (
              <button key={item.id} type="button" disabled={sending} className={`${styles.historyItem} ${conversation?.id === item.id ? styles.historyItemActive : ""}`} onClick={() => void loadConversation(item.id)}>
                <Text fw={700} size="sm" lineClamp={1}>{item.title}</Text>
                <Text size="xs" c="dimmed" lineClamp={1}>{item.client?.name || item.preview}</Text>
              </button>
            ))}
          </Stack>
        </ScrollArea>
      </aside>

      <section className={styles.chat}>
        <header className={styles.chatHeader}>
          <Group justify="space-between" wrap="nowrap">
            <Tooltip label="O cliente é identificado pela mensagem. Clique para ajustar o contexto."><Button size="compact-xs" variant="subtle" color="gray" leftSection={<IconBuilding size={15}/>} onClick={()=>setContextOpened(v=>!v)} className={styles.contextButton}>{selectedClient?.name||"Cliente automático"}</Button></Tooltip>
            <Group gap={4} wrap="nowrap">
              {conversation&&<Button variant="subtle" size="compact-xs" disabled={sending} onClick={()=>closed?void reopenConversation(conversation.status==="TRASH"):void archiveConversation()}>{closed?conversation.status==="TRASH"?"Restaurar":"Reabrir":"Finalizar conversa"}</Button>}
              {<ActionIcon className={styles.compactHistoryToggle} variant="subtle" color="gray" aria-label="Histórico de conversas" onClick={()=>setHistoryOpened(v=>!v)}><IconHistory size={18}/></ActionIcon>}
              {embedded&&<ActionIcon variant="subtle" aria-label="Nova conversa" disabled={sending} onClick={()=>void createConversation(null)}><IconMessageCirclePlus size={18}/></ActionIcon>}
              <Menu position="bottom-end"><Menu.Target><ActionIcon variant="subtle" color="gray" aria-label="Opções da assistente"><IconSettings size={18}/></ActionIcon></Menu.Target><Menu.Dropdown>
                <Menu.Label>{bootstrap?.configured?"OpenAI configurada · até "+bootstrap.dailyAiLimit+" perguntas IA por pessoa/dia":"OpenAI não configurada"}</Menu.Label>
                <Menu.Item disabled={!bootstrap?.configured||sending} onClick={()=>chooseMode("AUTO")}>Mesclado · base + IA {aiMode==="AUTO"?"✓":""}</Menu.Item>
                <Menu.Item disabled={!bootstrap?.configured||sending} onClick={()=>chooseMode("AI")}>Somente IA {aiMode==="AI"?"✓":""}</Menu.Item>
                <Menu.Item disabled={sending||closed} onClick={()=>chooseMode("INTERNAL")}>Somente base interna {aiMode==="INTERNAL"?"✓":""}</Menu.Item>
                {["MASTER","ADMIN"].includes(bootstrap?.currentUser.role||"")&&<Menu.Item onClick={()=>void (async()=>{try{const result=await readPayload(await fetch("/api/assistant/connection",{method:"POST"}));notifications.show({color:"green",title:"OpenAI",message:result.message});}catch(error){notifications.show({color:"red",title:"OpenAI",message:error instanceof Error?error.message:"Falha ao verificar a conexão."});}})()}>Verificar conexão OpenAI</Menu.Item>}
                <Menu.Divider/>{!closed&&<Menu.Item disabled={sending||closed} leftSection={<IconArchive size={16}/>} onClick={()=>void archiveConversation()}>Finalizar conversa</Menu.Item>}{closed&&<Menu.Item onClick={()=>void reopenConversation(conversation?.status==="TRASH")}>{conversation?.status==="TRASH"?"Restaurar histórico":"Reabrir conversa"}</Menu.Item>}{master&&conversation&&conversation.status!=="TRASH"&&<Menu.Item color="red" disabled={sending} onClick={()=>void deleteHistory()}>Excluir histórico</Menu.Item>}
              </Menu.Dropdown></Menu>
            </Group>
          </Group>
          <Collapse expanded={contextOpened}><Select mt="xs" searchable clearable aria-label="Ajustar cliente da conversa" placeholder="Opcional: escolher outro cliente" value={conversation?.clientId||null} onChange={value=>void changeClient(value)} data={(bootstrap?.clients||[]).map(c=>({value:c.id,label:c.name}))} disabled={sending||closed}/></Collapse>
          {<Collapse expanded={historyOpened}><SegmentedControl size="xs" fullWidth mt="xs" value={conversationView} data={historyOptions} disabled={sending} onChange={value=>void loadView(value)}/><Select mt="xs" aria-label="Histórico da assistente" placeholder="Escolha uma conversa" value={conversation?.id||null} onChange={id=>{if(id){void loadConversation(id);setHistoryOpened(false);}}} data={conversations.map(c=>({value:c.id,label:c.title}))} disabled={sending}/></Collapse>}
        </header>

        {closed&&<Text size="xs" c="dimmed" p="xs">{conversation?.status==="TRASH"?"Histórico excluído. Somente o Master pode restaurar.":"Conversa finalizada. Reabra para continuar ou inicie uma nova conversa."}</Text>}
        <ScrollArea viewportRef={viewport} className={styles.messages}>
          {!conversation?.messages.length ? (
            <div className={styles.empty}>
              <ThemeIcon size={64} radius={20} variant="light"><IconBrain size={34} /></ThemeIcon>
              <Title order={2} mt="md">Como posso ajudar?</Title>
              <Text c="dimmed" size="sm" ta="center" mt="xs">Pergunte sobre sua operação ou mencione um cliente pelo nome.</Text>
            </div>
          ) : (
            <Stack gap="lg" py="xl">
              {conversation.messages.map((item) => (
                <div key={item.id} className={`${styles.messageRow} ${item.role === "USER" ? styles.messageRowUser : ""}`}>
                  {item.role === "ASSISTANT" && <ThemeIcon size={34} radius="xl" variant="light"><IconBrain size={19} /></ThemeIcon>}
                  <Paper className={`${styles.bubble} ${item.role === "USER" ? styles.userBubble : styles.assistantBubble}`} radius="lg" p="md">
                    {item.role==="ASSISTANT"?<AssistantMessageContent text={item.content}/>:<Text className={styles.messageText}>{item.content}</Text>}
                    {item.metadata?.executionMode === "INTERNAL" && !item.metadata.conversational && <Badge size="xs" variant="light" mt="sm">Consulta direta</Badge>}
                    {item.metadata?.internalLinks && <Group gap="xs" mt="sm">{item.metadata.internalLinks.filter((link) => [...ASSISTANT_AREAS.map(area=>area.path),"/gestao","/extratos","/adquirentes"].includes(link.href) || safeNotionUrl(link.href)).map((link) => <Button key={link.href} component="a" href={link.href} target={safeNotionUrl(link.href) ? "_blank" : undefined} rel="noreferrer" size="xs" variant="light">{link.label}</Button>)}</Group>}
                    {item.role==="ASSISTANT"&&item.metadata?.executionMode==="INTERNAL"&&!item.metadata.conversational&&!item.metadata.toolEvents?.some(event=>event.name==="get_client_notion_access")&&bootstrap?.configured&&useExternalAI&&<Button size="compact-xs" variant="subtle" mt="xs" disabled={sending||closed} leftSection={<IconSparkles size={13}/>} onClick={()=>void sendMessage("Elabore a apresentação da resposta consultada, preservando todos os dados.",item.id)}>Elaborar com IA</Button>}
                    {item.role==="USER"&&sentFiles[item.id]?.map((file,index)=>{const intent=readerHints[item.id]?.[file.name]||assistantFileIntent(file.name,item.content);return intent?<Button key={index} size="xs" variant="light" mt="xs" onClick={()=>void openReader(file,item.content,intent)}>Abrir em {intent.label}</Button>:null;})}
                    {item.metadata?.reportTitle && <Button size="xs" variant="light" mt="sm" leftSection={<IconFileAnalytics size={15} />} onClick={() => {
                      const url = URL.createObjectURL(new Blob([item.content], { type: "text/plain;charset=utf-8" }));
                      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${item.metadata!.reportTitle!.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 150)}.txt`;
                      anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}>Baixar relatório</Button>}
                    {item.metadata?.categoryLearningPreview && conversation && <CategoryLearningPreviewCard
                      key={`${item.id}-${item.metadata.categoryLearningPreview.revision}`}
                      conversationId={conversation.id} messageId={item.id} preview={item.metadata.categoryLearningPreview}
                      disabled={sending || !bootstrap?.canLearnCategories} onBusy={setSending} onRefresh={() => loadConversation(conversation.id)} />}
                    {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                      <Group gap={6} mt="sm">{item.attachments.map((attachment, index) => <Badge key={`${attachment.name}-${index}`} variant="light" leftSection={<IconPaperclip size={12} />}>{attachment.name || "Arquivo"}</Badge>)}</Group>
                    )}
                    <Text size="xs" c="dimmed" mt={8} ta="right">{formatTime(item.createdAt)}</Text>
                  </Paper>
                </div>
              ))}
              {sending && (
                <div className={styles.messageRow}>
                  <ThemeIcon size={34} radius="xl" variant="light"><IconBrain size={19} /></ThemeIcon>
                  <Paper className={styles.assistantBubble} radius="lg" p="md"><Group gap="sm"><Loader size="xs" /><Text size="sm">Consultando e analisando…</Text></Group></Paper>
                </div>
              )}
            </Stack>
          )}
        </ScrollArea>

        <footer className={styles.composerArea}>
          {!sending&&!closed&&<div className={styles.suggestions} aria-label="Sugestões de perguntas">{assistantSuggestions(message).map(question=><button key={question} type="button" onClick={()=>{const resolution=resolveClientMention(message,bootstrap?.clients||[],selectedClient);setMessage(question+(resolution.kind==="resolved"?" Cliente: "+resolution.client.name+".":""));}}>{question}</button>)}</div>}
          {files.length > 0 && (
            <Group gap={8} mb="xs">
              {files.map((file, index) => (
                <Badge key={`${file.name}-${index}`} variant="outline" rightSection={<ActionIcon size="xs" variant="transparent" onClick={() => setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}><IconX size={12} /></ActionIcon>}>{file.name}</Badge>
              ))}
              <ActionIcon variant="subtle" color="gray" onClick={() => setFiles([])} aria-label="Remover anexos"><IconTrash size={16} /></ActionIcon>
            </Group>
          )}
          <div className={styles.composer}>
            <FileButton multiple onChange={(selected) => setFiles((current) => [...current, ...selected].slice(0, 5))} accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.ofx,.xml">
              {(props) => <Tooltip label="Anexar até 5 arquivos"><ActionIcon {...props} disabled={sending||closed} size="lg" variant="subtle" aria-label="Anexar arquivos"><IconPaperclip size={21} /></ActionIcon></Tooltip>}
            </FileButton>
            <Textarea
              autosize
              minRows={1}
              maxRows={6}
              placeholder="Escreva sua pergunta ou anexe um arquivo…"
              aria-label="Mensagem para a assistente"
              value={message}
              onChange={(event) => setMessage(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
              disabled={sending||closed}
              className={styles.textarea}
            />
            <Button className={styles.sendButton} px="sm" disabled={sending || closed || (!message.trim() && files.length === 0)} loading={sending} onClick={() => void sendMessage()} aria-label="Enviar mensagem"><IconSend size={19} /></Button>
          </div>
          <Text size="xs" c="dimmed" ta="center" mt={8}>{aiMode === "AI" ? "Somente IA · interpretação e respostas organizadas" : aiMode === "AUTO" ? "Mesclado · base interna + IA" : "Somente base interna · sem consumo de IA"}</Text>
        </footer>
      </section>
    </div>
  );
}
