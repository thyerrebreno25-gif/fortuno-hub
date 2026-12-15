"use client";
import {WhatsAppFormattedText} from "./message-editor";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {ActionIcon,Alert,Stack,Button,Group,Image,Modal,Popover,Text,Tooltip} from "@mantine/core";
import { IconMail, IconLock, IconArrowsExchange, IconCircleCheck, IconArrowDown, IconDownload, IconMoodSmile, IconCornerUpLeft, IconPhoneIncoming, IconPhoneOutgoing, IconPhoneOff, IconVideo } from "@tabler/icons-react";
import {notifications} from "@mantine/notifications";
import {displayMentions,displayMentionTargets,hasNumericMention,type DisplayMentionTarget} from "./mention-display";
import {internalNote} from "./internal-note";
import {messageSenderName} from "./contact-name";
import {callLabel, type WhatsAppCall} from "./call-core";
import {REACTION_EMOJIS,type MessageReaction} from "./reaction-core";
import type {QuotedMessage} from "./quote-core";
import {QuotedMessagePreview} from "./quoted-message";
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {AudioTranscription} from "./audio-transcription";
import {CreateFinancialEntry} from "./create-financial-entry";
import {ForwardMessage} from "./forward-message";
import type {MessageMutation} from "./message-edit";
import {MessageActions} from "./message-actions";
import {ImageZoomViewer} from "./image-zoom-viewer";
import {ConversationSearch,type ConversationSearchResult,type ConversationSearchLoader} from "./conversation-search";
import { mediaKind } from "./media";
import styles from "@/app/(platform)/whatsapp/whatsapp.module.css";
type Attachment = { id: string; name: string; mimeType: string | null;archiveStatus?:string|null;retainedUntil?:string|null };
type Message = { id: string; sourceTicketId?: string; clientRequestId?:string|null;reconciledEchoId?:string|null;direction: "INBOUND" | "OUTBOUND" | "INTERNAL"; fromName: string | null; textBody: string | null; receivedAt: string; deliveryStatus: string | null; mentionTargets?:unknown;internalType?:string|null; call?:WhatsAppCall|null;forwarded?:boolean;audioTranscript?:string|null;deletedAt?:string|null;editedAt?:string|null; replyTo?:QuotedMessage|null; reaction?:MessageReaction|null; customerReactions?:MessageReaction[]; attachments: Attachment[] };
const delivery: Record<string, string> = { accepted: "Enviando", sent: "Enviada", delivered: "Entregue", read: "Lida", failed: "Falha no envio" };
function AttachmentPreview({ conversationId, attachment, message, transcript }: { conversationId: string; attachment: Attachment; message: string;transcript?:string|null }) {
  const [opened, setOpened] = useState(false), [failed, setFailed] = useState(false);
  const [mediaError,setMediaError]=useState<string|null>(null),[attempt,setAttempt]=useState(0);
  const src = `/api/whatsapp/${conversationId}/attachments/${attachment.id}`;
  const preview = src + "?preview=1&attempt="+attempt;
  useEffect(()=>{if(!failed)return;const controller=new AbortController();void fetch(preview,{cache:"no-store",signal:controller.signal}).then(async response=>{if(!response.ok){const body=await response.json();if(!controller.signal.aborted&&typeof body.error==="string")setMediaError(body.error);}}).catch(()=>{});return()=>controller.abort();},[failed,preview]);
  const kind = mediaKind(attachment.mimeType, attachment.name, message);
  return <div className={styles.attachment}>
    {attachment.archiveStatus&&<Text size="10px" c={attachment.archiveStatus==="UNAVAILABLE"?"orange":"dimmed"} title={attachment.retainedUntil?"Retenção mínima até "+new Date(attachment.retainedUntil).toLocaleDateString("pt-BR"):"O Hub está preservando uma cópia privada deste arquivo."}>{attachment.archiveStatus==="SAVED"?"Guardado no Hub":attachment.archiveStatus==="UNAVAILABLE"?"Cópia não preservada · arquivo indisponível na integração":"Preservando arquivo no Hub…"}</Text>}
    {!failed && kind === "image" && <><button type="button" className={styles.imageButton} onClick={() => setOpened(true)} aria-label="Ampliar imagem"><Image loading="lazy" decoding="async" src={preview} alt="Imagem da mensagem" fit="contain" className={styles.chatImage} onError={() => setFailed(true)} /></button><Modal opened={opened} onClose={() => setOpened(false)} title="Imagem da mensagem" size="min(1600px, calc(100vw - 32px))" yOffset={16} centered>{opened&&<ImageZoomViewer src={preview} download={src}/>}</Modal></>}
    {!failed && kind === "audio" && <audio controls preload="none" src={preview} className={styles.chatAudio} onError={() => setFailed(true)}>Seu navegador não suporta áudio.</audio>}
    {!failed && kind === "video" && <video controls preload="none" src={preview} className={styles.chatVideo} onError={() => setFailed(true)}><track kind="captions" />Seu navegador não suporta vídeo.</video>}
    {kind==="audio"&&<AudioTranscription conversationId={conversationId} attachmentId={attachment.id} initialText={transcript}/>}
    {failed && <><Text size="xs" c="red">{mediaError||"Não foi possível carregar a prévia. Tente novamente ou baixe o arquivo."}</Text><Button size="compact-xs" variant="subtle" onClick={()=>{setMediaError(null);setFailed(false);setAttempt(value=>value+1);}}>Tentar novamente</Button></>}
    <Button className={styles.attachmentDownload} title={kind === "file" ? attachment.name : undefined} component="a" href={src} target="_blank" rel="noreferrer" size="compact-xs" variant="subtle" color="gray" leftSection={<IconDownload size={13} />}>{kind === "file" ? attachment.name : kind === "audio" ? "Baixar áudio" : kind === "video" ? "Baixar vídeo" : "Baixar imagem"}</Button>
  </div>;
}
export const ChatMessages = memo(function ChatMessages({ group=false,conversationId, messages:liveMessages, senderName, hasOlder, loadingOlder, onLoadOlder, onRead, onUnread, canReact, onReaction, canReply, onReply, onChanged, clientId, clientName,searchOpened=false,onCloseSearch=()=>{},searchMessages,loadHistoryPage }: { searchMessages?:ConversationSearchLoader;loadHistoryPage?:(cursor:{around?:string;before?:string},signal:AbortSignal)=>Promise<{messages:Message[];hasOlderMessages:boolean}>;searchOpened?:boolean;onCloseSearch?:()=>void;group?:boolean;conversationId: string; messages: Message[]; senderName: string;clientId?:string|null;clientName?:string|null; hasOlder?: boolean; loadingOlder?: boolean; onLoadOlder?: () => void; onUnread?:(conversationId:string,messageId:string)=>void; onRead?: (id: string, messageId: string, sourceTicketId?:string) => void; canReact?:boolean;onReaction?:(conversationId:string,messageId:string,reaction:MessageReaction)=>void;onChanged?:(update?:MessageMutation)=>void;canReply?:boolean;onReply?:(conversationId:string,quote:QuotedMessage)=>void }) {
  const viewport = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null);
  const sticky = useRef(true), previous = useRef({ conversationId: "", lastId: "" });
  const [anchor,setAnchor]=useState<{conversationId:string;messages:Message[];hasOlder:boolean;targetId:string}|null>(null),[jumpBusy,setJumpBusy]=useState(false),[jumpError,setJumpError]=useState('');
  const anchored=anchor?.conversationId===conversationId?anchor:null,messages=anchored?.messages||liveMessages;
  const jumpRequest=useRef<AbortController|null>(null);
  useEffect(()=>()=>jumpRequest.current?.abort(),[conversationId]);
  useLayoutEffect(()=>{if(!anchored)return;const node=viewport.current?.querySelector<HTMLElement>('[data-message-id="'+CSS.escape(anchored.targetId)+'"]');if(node){sticky.current=false;node.scrollIntoView({block:'center'});}},[anchored]);
  async function jumpToMessage(result:ConversationSearchResult){
   jumpRequest.current?.abort();const controller=new AbortController();jumpRequest.current=controller;setJumpBusy(true);setJumpError('');sticky.current=false;
   try{const body=loadHistoryPage?{ticket:await loadHistoryPage({around:result.id},controller.signal)}:await fetch('/api/whatsapp/'+conversationId+'?around='+encodeURIComponent(result.id),{cache:'no-store',signal:controller.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);return body;});if(!body.ticket.messages.some((row:Message)=>row.id===result.id))throw Error('A mensagem não está mais disponível.');if(!controller.signal.aborted){setAnchor({conversationId,messages:body.ticket.messages,hasOlder:body.ticket.hasOlderMessages,targetId:result.id});setHighlightId(result.id);}}
   catch(error){if(!controller.signal.aborted)setJumpError(error instanceof Error?error.message:'Não foi possível ir até a mensagem.');}finally{if(!controller.signal.aborted)setJumpBusy(false);}
  }
  async function loadAnchorOlder(){if(!anchored||jumpBusy)return;setJumpBusy(true);setJumpError('');const controller=new AbortController();jumpRequest.current?.abort();jumpRequest.current=controller;try{const body=loadHistoryPage?{ticket:await loadHistoryPage({before:anchored.messages[0].id},controller.signal)}:await fetch('/api/whatsapp/'+conversationId+'?before='+encodeURIComponent(anchored.messages[0].id),{cache:'no-store',signal:controller.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);return body;});if(!controller.signal.aborted)setAnchor({...anchored,messages:[...body.ticket.messages,...anchored.messages],hasOlder:body.ticket.hasOlderMessages});}catch(error){if(!controller.signal.aborted)setJumpError(error instanceof Error?error.message:'Falha ao carregar histórico.');}finally{if(!controller.signal.aborted)setJumpBusy(false);}}


  const [mentionNames,setMentionNames]=useState<{id:string;targets:DisplayMentionTarget[]}>({id:"",targets:[]});
  const numericMentions=group&&messages.some(message=>hasNumericMention(displayMentions(message.textBody||"",message.mentionTargets)));
  useEffect(()=>{if(!numericMentions)return;const controller=new AbortController();void fetch('/api/whatsapp/'+encodeURIComponent(conversationId)+'/info?members=1',{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json():null).then(body=>{if(!controller.signal.aborted)setMentionNames({id:conversationId,targets:displayMentionTargets(body?.profile?.participants)});}).catch(()=>{});return()=>controller.abort();},[conversationId,numericMentions]);
  const mentionAliases=mentionNames.id===conversationId?mentionNames.targets:[];
  const reviewRequest=useRef<AbortController|null>(null);
  const [highlightId,setHighlightId]=useState<string|null>(null);
  const [review,setReview]=useState<{loading:boolean;error?:string;quote:QuotedMessage;message?:{id:string;sourceTicketId:string;fromName:string|null;textBody:string|null;receivedAt:string;attachments:Attachment[]}}|null>(null);
  useEffect(()=>()=>reviewRequest.current?.abort(),[conversationId]);
  useEffect(()=>{if(!highlightId)return;const timer=setTimeout(()=>setHighlightId(null),2200);return()=>clearTimeout(timer);},[highlightId]);
  const openOriginal=useCallback(async(quote:QuotedMessage)=>{
    const original=quote.id?viewport.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(quote.id)}"]`):null;
    if(original){sticky.current=false;original.scrollIntoView({block:"center",behavior:"smooth"});setHighlightId(quote.id);return;}
    reviewRequest.current?.abort();
    if(!quote.id){setReview({loading:false,quote,error:"A mensagem original ainda não está no histórico sincronizado. A referência disponível aparece abaixo."});return;}
    const controller=new AbortController();reviewRequest.current=controller;setReview({loading:true,quote});
    try{const response=await fetch(`/api/whatsapp/${conversationId}/messages/${encodeURIComponent(quote.id)}`,{cache:"no-store",signal:controller.signal});const body=await response.json();if(!response.ok)throw new Error(body.error||"Não foi possível abrir a mensagem original.");if(!controller.signal.aborted)setReview({loading:false,quote,message:body.message});}catch(error){if(!controller.signal.aborted)setReview({loading:false,quote,error:error instanceof Error?error.message:"Não foi possível abrir a mensagem original."});}
  },[conversationId]);
  const firstMessageId = messages[0]?.id;
  const prepend = useRef<{id:string;top:number;height:number}|null>(null);
  useLayoutEffect(() => { const saved = prepend.current; const node = viewport.current; if (saved && node && saved.id === conversationId) node.scrollTop = saved.top + node.scrollHeight - saved.height; prepend.current = null; }, [conversationId, firstMessageId]);
  const [hasNew, setHasNew] = useState(false);
  const last = messages.at(-1);
  const lastConfirmed = messages.filter(message => !message.id.startsWith("pending:")).at(-1);
  useEffect(() => {
    const switched = previous.current.conversationId !== conversationId;
    const changed = previous.current.lastId !== (last?.id || "");
    previous.current = { conversationId, lastId: last?.id || "" };
    if (!switched && !changed) return;
    const frame = requestAnimationFrame(() => {
      if (!anchored && (switched || sticky.current || last?.direction === "OUTBOUND" && last.id.startsWith("pending:"))) {
        sticky.current = true; if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight; setHasNew(false);
      } else setHasNew(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [conversationId, last?.id, last?.direction, anchored]);
  useEffect(() => {
    const observer = new ResizeObserver(() => { if (!anchored && sticky.current && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight; });
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, [anchored]);
  useEffect(() => {
    const visibleRead = () => { if(anchored)return;const el = viewport.current; if (lastConfirmed?.id && el && document.visibilityState === "visible" && el.scrollHeight - el.scrollTop - el.clientHeight < 90) onRead?.(conversationId, lastConfirmed.id, lastConfirmed.sourceTicketId); };
    const timer = setTimeout(visibleRead, 700);
    const el = viewport.current;
    el?.addEventListener("scroll", visibleRead, { passive: true });
    document.addEventListener("visibilitychange", visibleRead);
    window.addEventListener("focus", visibleRead);
    return () => { clearTimeout(timer); el?.removeEventListener("scroll", visibleRead); document.removeEventListener("visibilitychange", visibleRead); window.removeEventListener("focus", visibleRead); };
  }, [conversationId, lastConfirmed?.id, lastConfirmed?.sourceTicketId, onRead, anchored]);
  return <div className={styles.messagesFrame}>{(anchored||jumpBusy)&&<Group justify="space-between" p="xs"><Text size="sm">{jumpBusy?"Localizando mensagem…":"Histórico na data pesquisada"}</Text><Button size="xs" variant="light" onClick={()=>{jumpRequest.current?.abort();setAnchor(null);setJumpBusy(false);setJumpError('');sticky.current=true;}}>Voltar às mensagens recentes</Button></Group>}{jumpError&&<Alert color="red" withCloseButton onClose={()=>setJumpError('')}>{jumpError}</Alert>}
    <div ref={viewport} className={styles.messages} role="log" aria-label="Mensagens da conversa" data-conversation-id={conversationId} onScroll={() => { const el = viewport.current; if (!el) return; sticky.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; if (sticky.current) setHasNew(false); }}>
      <div ref={content}>{(anchored?anchored.hasOlder:hasOlder) && <Group justify="center" py="sm"><Button variant="light" size="xs" loading={anchored?jumpBusy:loadingOlder} onClick={() => { sticky.current = false; if (viewport.current) prepend.current = {id:conversationId,top:viewport.current.scrollTop,height:viewport.current.scrollHeight}; if(anchored)void loadAnchorOlder();else onLoadOlder?.(); }}>Carregar mensagens anteriores</Button></Group>}{messages.map((message,index)=><Fragment key={message.id}>{message.sourceTicketId&&message.sourceTicketId!==messages[index-1]?.sourceTicketId&&message.sourceTicketId!==conversationId&&<Group justify="center" py="sm"><Text size="xs" c="dimmed">Histórico de atendimento anterior</Text></Group>}<MessageBubble mentionAliases={mentionAliases} message={message} conversationId={conversationId} senderName={senderName} onUnread={onUnread} canReact={canReact} onReaction={onReaction} canReply={canReply} onReply={onReply} onOpenOriginal={openOriginal} clientId={clientId} clientName={clientName} onChanged={onChanged} highlighted={message.id===highlightId}/></Fragment>)}</div>
    </div>
    <ConversationSearch searchMessages={searchMessages} key={conversationId} conversationId={conversationId} opened={searchOpened} onClose={onCloseSearch} onSelect={(result:ConversationSearchResult)=>{
      const node=viewport.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(result.id)}"]`);
      if(node){sticky.current=false;node.scrollIntoView({block:"center",behavior:"smooth"});setHighlightId(result.id);}
      else {void jumpToMessage(result);}
    }}/>
    <Modal opened={Boolean(review)} onClose={()=>{reviewRequest.current?.abort();setReview(null);}} title="Mensagem original" size="lg" centered><Stack>{review?.loading?<FortunoLoading withinPanel variant="panel" label="Carregando"/>:<>{review?.error&&<Alert color="orange">{review.error}</Alert>}{review?.message?<><Group justify="space-between"><Text fw={750}>{review.message.fromName||"Mensagem original"}</Text><Text size="xs" c="dimmed">{messageTime.format(new Date(review.message.receivedAt))}</Text></Group><Text style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{displayMentions(review.message.textBody||"",mentionAliases)}</Text>{review.message.attachments.map(attachment=><AttachmentPreview key={attachment.id} conversationId={review.message!.sourceTicketId} attachment={attachment} message={review.message!.textBody||""}/>)}</>:review&&<QuotedMessagePreview quote={review.quote}/>}</>}</Stack></Modal>
    {hasNew && <Button className={styles.newMessages} size="xs" radius="xl" leftSection={<IconArrowDown size={14} />} onClick={() => { sticky.current = true; if (viewport.current) viewport.current.scrollTo({ top: viewport.current.scrollHeight, behavior: "smooth" }); setHasNew(false); }}>Novas mensagens</Button>}
  </div>;
});

const messageTime=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const MessageBubble=memo(function MessageBubble({mentionAliases,message,conversationId,senderName,canReact,onReaction,canReply,onReply,onOpenOriginal,highlighted,onChanged,onUnread,clientId,clientName}:{mentionAliases:DisplayMentionTarget[];message:Message;conversationId:string;senderName:string;canReact?:boolean;onReaction?:(conversationId:string,messageId:string,reaction:MessageReaction)=>void;onChanged?:(update?:MessageMutation)=>void;canReply?:boolean;onReply?:(conversationId:string,quote:QuotedMessage)=>void;onOpenOriginal:(quote:QuotedMessage)=>void;highlighted:boolean;onUnread?:(conversationId:string,messageId:string)=>void;clientId?:string|null;clientName?:string|null}){
 const note=message.direction==="INTERNAL"?internalNote(message.internalType,message.textBody,message.fromName||"Equipe"):null;
 const [pickerOpened,setPickerOpened]=useState(false),[reacting,setReacting]=useState(false);
 const [reactionAvailable]=useState(()=>Date.now()-new Date(message.receivedAt).getTime()<=7*24*60*60*1000);
 async function react(emoji:string){
   if(reacting||!canReact)return;setPickerOpened(false);setReacting(true);
   try{const response=await fetch(`/api/whatsapp/${conversationId}/reactions`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messageId:message.id,emoji})});const body=await response.json();if(!response.ok)throw new Error(body.error||"Não foi possível reagir.");onReaction?.(conversationId,message.id,body.reaction);}catch(error){notifications.show({color:"red",message:error instanceof Error?error.message:"Não foi possível reagir."});}finally{setReacting(false);}
 }
 return <div data-message-id={message.id} data-highlighted={highlighted||undefined} className={`${styles.messageRow} ${message.direction === "OUTBOUND" ? styles.outbound : message.direction === "INTERNAL" ? styles.internal : ""}`}>
        <div className={`${styles.bubble} ${note?(note.kind==="comment"?styles.internalNote:styles.internalEvent):""}`}>
          {message.forwarded&&<Text size="xs" c="dimmed" mb={4}>Encaminhada</Text>}{message.deletedAt&&<Text size="xs" c="red" fw={700} mb={4}>Mensagem excluída no WhatsApp · conteúdo preservado no Hub</Text>}
          {message.editedAt&&<Text size="xs" c="dimmed" mb={4}>Editada</Text>}
          {message.replyTo&&<QuotedMessagePreview quote={message.replyTo} onOpen={()=>onOpenOriginal(message.replyTo!)}/>}
          {note?<><div className={styles.internalNoteHeader}><span>{note.kind==="transfer"?<IconArrowsExchange size={14}/>:note.kind==="resolved"?<IconCircleCheck size={14}/>:<IconLock size={13}/>}<strong>{note.title}</strong><span className={styles.internalOnly}>Somente a equipe</span></span><time>{messageTime.format(new Date(message.receivedAt))}</time></div>{note.kind==="assigned"?null:note.kind==="comment"?<Text size="xs" fw={700} mb={5}>{message.fromName||"Equipe"}</Text>:<Text size="xs" className={styles.internalEventDescription}><strong>{message.fromName||"Equipe"}</strong>{note.kind==="transfer"?<> transferiu para <strong>{note.destination}</strong>{note.sector&&<span className={styles.internalSector}>{note.sector}</span>}</>:" finalizou o chamado"}</Text>}{note.body&&<Text size="sm" className={styles.messageBody}>{note.body}</Text>}</>:<Text size="xs" fw={800} mb={4}>{messageSenderName(message.fromName,senderName,message.direction === "OUTBOUND")}</Text>}
          {message.call && <Group gap="sm" wrap="nowrap" align="flex-start"><span className={styles.callIcon} data-missed={message.call.status==="missed"}>{message.call.media==="video"?<IconVideo size={22}/>:message.call.status==="missed"?<IconPhoneOff size={22}/>:message.direction==="OUTBOUND"?<IconPhoneOutgoing size={22}/>:<IconPhoneIncoming size={22}/>}</span><div><Text size="sm" fw={700}>{callLabel(message.call,message.direction==="OUTBOUND")}</Text><Text size="xs" c="dimmed" mt={3}>{message.direction==="OUTBOUND"?"Ligação realizada":"Ligação recebida"}{message.call.durationSeconds!==undefined?` · ${Math.floor(message.call.durationSeconds/60)}min ${message.call.durationSeconds%60}s`:""}</Text></div></Group>}
          {!note && !message.call && message.textBody && !(message.attachments.length && /^\[(Image|Audio|Video|Sticker|Document)Message\]$/.test(message.textBody)) && <div className={styles.messageBody}><WhatsAppFormattedText text={displayMentions(message.textBody,[...displayMentionTargets(message.mentionTargets),...mentionAliases])}/></div>}
          {message.attachments.map((attachment) => <AttachmentPreview key={attachment.id} conversationId={message.sourceTicketId||conversationId} attachment={attachment} transcript={message.audioTranscript} message={message.textBody || ""} />)}
          {!note&&<Group justify="flex-end" gap={6} mt={5}>{onUnread&&!message.id.startsWith("pending:")&&<Tooltip label="Marcar como não lida"><ActionIcon variant="subtle" color="gray" size="sm" aria-label="Marcar mensagem como não lida" onClick={()=>onUnread(conversationId,message.id)}><IconMail size={15}/></ActionIcon></Tooltip>}{!message.call&&canReact&&message.direction==="OUTBOUND"&&!message.deletedAt&&!message.id.startsWith("pending:")&&<MessageActions conversationId={conversationId} message={message} onChanged={onChanged}/>}{message.direction === "OUTBOUND" && message.deliveryStatus && <Text size="xs" c={["failed", "unconfirmed"].includes(message.deliveryStatus) ? "red" : "dimmed"}>{message.deliveryStatus === "unconfirmed" ? "Envio não confirmado · confira antes de reenviar" : delivery[message.deliveryStatus] || message.deliveryStatus}</Text>}<Text size="xs" c="dimmed">{messageTime.format(new Date(message.receivedAt))}</Text></Group>}
          {Boolean(message.customerReactions?.length||message.reaction?.emoji)&&<div className={styles.reactionGroup}>{message.customerReactions?.map((reaction,index)=><span key={index} className={styles.messageReaction} title={`Reação de ${reaction.name}`} aria-label={`Reação ${reaction.emoji} de ${reaction.name}`}>{reaction.emoji}</span>)}
          {message.reaction?.emoji&&<span className={styles.messageReaction} title={`Reação enviada por ${message.reaction.name}`} aria-label={`Reação ${message.reaction.emoji} enviada por ${message.reaction.name}`}>{message.reaction.emoji}</span>}</div>}
        </div>
        {!message.call&&canReact&&message.direction!=="INTERNAL"&&!message.id.startsWith("pending:")&&<CreateFinancialEntry conversationId={conversationId} clientId={clientId} clientName={clientName} message={message}/>}
        {!message.call&&canReact&&message.direction!=="INTERNAL"&&!message.deletedAt&&!message.id.startsWith("pending:")&&<ForwardMessage conversationId={conversationId} messageId={message.id}/>}

        {!message.call&&canReply&&message.direction!=="INTERNAL"&&!message.id.startsWith("pending:")&&<Tooltip label="Responder à mensagem"><ActionIcon className={styles.reactionTrigger} variant="subtle" color="gray" aria-label="Responder à mensagem" onClick={()=>onReply?.(conversationId,{id:message.id,sourceTicketId:message.sourceTicketId||conversationId,fromName:message.fromName,textBody:message.textBody?.slice(0,1000)||null,receivedAt:message.receivedAt,attachmentName:message.attachments[0]?.name||null})}><IconCornerUpLeft size={18}/></ActionIcon></Tooltip>}
        {!message.call&&canReact&&message.direction==="INBOUND"&&!message.id.startsWith("pending:")&&reactionAvailable&&<Popover opened={pickerOpened} onChange={setPickerOpened} position="top" withArrow shadow="md"><Popover.Target><Tooltip label="Reagir à mensagem"><ActionIcon className={styles.reactionTrigger} variant="subtle" color="gray" aria-label="Reagir à mensagem" loading={reacting} onClick={()=>setPickerOpened(value=>!value)}><IconMoodSmile size={18}/></ActionIcon></Tooltip></Popover.Target><Popover.Dropdown p="xs"><div className={styles.emojiGrid}>{REACTION_EMOJIS.map(emoji=><ActionIcon key={emoji} variant="subtle" size={32} aria-label={`Reagir com ${emoji}`} onClick={()=>void react(emoji)}><span style={{fontSize:22}}>{emoji}</span></ActionIcon>)}</div>{message.reaction?.emoji&&<Button variant="subtle" color="gray" size="compact-xs" mt="xs" fullWidth onClick={()=>void react("")}>Remover reação</Button>}</Popover.Dropdown></Popover>}
      </div>;
});
