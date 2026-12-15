"use client";
import {AutomaticWritingReview} from "@/modules/ai/automatic-writing-review";
import {captureEditorReview,applyEditorReview} from "@/modules/ai/editor-review";
import {useEffect,useRef,useState} from "react";
import {ActionIcon,Alert,Button,Checkbox,FileButton,Group,Modal,Popover,Select,Stack,TagsInput,Text,TextInput,Tooltip} from "@mantine/core";
import {IconBold,IconItalic,IconUnderline,IconStrikethrough,IconList,IconListNumbers,IconLink,IconPaperclip,IconSend,IconTrash,IconAlignLeft,IconAlignCenter,IconAlignRight,IconArrowBackUp,IconArrowForwardUp} from "@tabler/icons-react";
import {composeRequest as request} from "../compose-request";
import {createClient} from "@/lib/supabase/client";
import {composeFileInfo,type RichEmailNode} from "../compose-content";
type Uploaded={id:string;name:string;size:number};
type Props={opened:boolean;onClose:()=>void;onSent:(message:string)=>void;clients:Array<{value:string;label:string}>};
export function serializeEmailEditor(root:HTMLElement):RichEmailNode[]{
 const allowed=new Set(["p","div","br","b","strong","i","em","u","s","strike","ul","ol","li","blockquote","a","span","font"]);
 const walk=(parent:Node):RichEmailNode[]=>Array.from(parent.childNodes).flatMap(node=>{
  if(node.nodeType===Node.TEXT_NODE)return [{text:node.textContent||""}];
  if(!(node instanceof HTMLElement))return [];
  const tag=node.tagName.toLowerCase();if(["script","style","iframe","object"].includes(tag))return [];
  if(!allowed.has(tag))return walk(node);
  const rawColor=node.style.color||node.getAttribute("color")||"";
  const rgb=rawColor.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  const color=rgb?"#"+rgb.slice(1).map(value=>Math.max(0,Math.min(255,Number(value))).toString(16).padStart(2,"0")).join(""):rawColor;
  return [{tag,children:tag==="br"?[]:walk(node),...(tag==="a"?{href:node.getAttribute("href")||""}:{}),...(color?{color}:{}),...(node.style.textAlign?{align:node.style.textAlign}:{})}];
 });
 return walk(root);
}
export function EmailCompose({opened,onClose,onSent,clients}:Props){
 const [draftRevision,setDraftRevision]=useState(0);
 const [draft,setDraft]=useState<{draftId:string;from:string}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[checking,setChecking]=useState(false);
 const [to,setTo]=useState<string[]>([]),[cc,setCc]=useState<string[]>([]),[bcc,setBcc]=useState<string[]>([]),[subject,setSubject]=useState(""),[clientId,setClientId]=useState<string|null>(null);
 const [signature,setSignature]=useState(true),[files,setFiles]=useState<Uploaded[]>([]),[link,setLink]=useState(""),[linkOpen,setLinkOpen]=useState(false);
 const editor=useRef<HTMLDivElement|null>(null),selection=useRef<Range|null>(null),creating=useRef<Promise<unknown>|null>(null),sending=useRef(false),fileLock=useRef(false),content=useRef("");
 useEffect(()=>{
  if(!opened||draft||creating.current)return;
  setBusy(true);setError("");
  creating.current=request({action:"create"}).then(result=>setDraft(result)).catch(cause=>setError(cause.message)).finally(()=>{creating.current=null;setBusy(false);});
 },[opened,draft]);
 function remember(){const selected=window.getSelection();if(selected?.rangeCount&&editor.current?.contains(selected.anchorNode))selection.current=selected.getRangeAt(0).cloneRange();if(editor.current&&content.current!==editor.current.innerHTML){content.current=editor.current.innerHTML;setDraftRevision(v=>v+1);}}
 function format(command:string,value?:string){
  if(busy||checking)return;
  editor.current?.focus();if(selection.current&&editor.current?.contains(selection.current.startContainer)){const current=window.getSelection();current?.removeAllRanges();current?.addRange(selection.current);}
  document.execCommand(command,false,value);remember();
 }
 async function upload(selected:File[]){
  if(!draft||fileLock.current||!selected.length)return;
  fileLock.current=true;setBusy(true);setError("");
  try{
   let current=[...files];
   if(current.length+selected.length>20)throw Error("Use no máximo 20 anexos.");
   for(const file of selected)composeFileInfo(file.name,file.size);
   if([...current,...selected].reduce((sum,file)=>sum+file.size,0)>24*1024*1024)throw Error("Os anexos ultrapassam o limite total de 24 MB.");
   for(const file of selected){
    const prepared=await request({action:"prepare",draftId:draft.draftId,name:file.name,size:file.size});
    const result=await createClient().storage.from(prepared.bucket).uploadToSignedUrl(prepared.path,prepared.token,file,{contentType:prepared.mimeType});
    if(result.error){await request({action:"remove",draftId:draft.draftId,attachmentId:prepared.id}).catch(()=>undefined);throw Error("Não foi possível anexar "+file.name+". Tente novamente.");}
    current=[...current,{id:prepared.id,name:file.name,size:file.size}];setFiles(current);
   }
  }catch(cause){setError(cause instanceof Error?cause.message:"Falha ao anexar arquivos.");}
  finally{fileLock.current=false;setBusy(false);}
 }
 async function remove(file:Uploaded){
  if(!draft||busy||checking)return;setBusy(true);setError("");
  try{await request({action:"remove",draftId:draft.draftId,attachmentId:file.id});setFiles(current=>current.filter(f=>f.id!==file.id));}
  catch(cause){setError(cause instanceof Error?cause.message:"Falha ao retirar anexo.");}finally{setBusy(false);}
 }
 async function send(){
  if(!draft||sending.current||busy)return;
  sending.current=true;setBusy(true);setError("");
  try{
   const fields={to,cc,bcc,subject,clientId,files,signature},result=await request({action:"send",draftId:draft.draftId,to:fields.to,cc:fields.cc,bcc:fields.bcc,subject:fields.subject,content:editor.current?serializeEmailEditor(editor.current):[],attachmentIds:fields.files.map(f=>f.id),includeSignature:fields.signature,clientId:fields.clientId});
   setDraft(null);setTo([]);setCc([]);setBcc([]);setSubject("");setFiles([]);setClientId(null);setChecking(false);selection.current=null;content.current="";
   if(editor.current)editor.current.innerHTML="";
   onSent(result.message||"E-mail enviado com sucesso.");onClose();
  }catch(cause){if(cause&&typeof cause==="object"&&"code" in cause&&cause.code==="EMAIL_SEND_UNCONFIRMED")setChecking(true);setError(cause instanceof Error?cause.message:"Não foi possível confirmar o envio. Confira no Gmail.");}
  finally{sending.current=false;setBusy(false);}
 }
 const commands=[["bold","Negrito",IconBold],["italic","Itálico",IconItalic],["underline","Sublinhado",IconUnderline],["strikeThrough","Tachado",IconStrikethrough],["insertUnorderedList","Lista com marcadores",IconList],["insertOrderedList","Lista numerada",IconListNumbers],["justifyLeft","Alinhar à esquerda",IconAlignLeft],["justifyCenter","Centralizar",IconAlignCenter],["justifyRight","Alinhar à direita",IconAlignRight],["undo","Desfazer",IconArrowBackUp],["redo","Refazer",IconArrowForwardUp]] as const;
 return <Modal opened={opened} onClose={()=>{if(!busy){remember();onClose();}}} title="Nova mensagem" size="xl" centered closeOnClickOutside={false}>
  <Stack gap="sm">
   {error&&<Alert color="red">{error}</Alert>}
   <Text size="xs" c="dimmed">De: {draft?.from||"Preparando a caixa de envio…"}</Text>
   <TagsInput label="Para" placeholder="Digite um ou mais e-mails" value={to} onChange={setTo} splitChars={[",",";"," "]} acceptValueOnBlur disabled={busy||checking} clearable/>
   <Group grow align="start"><TagsInput label="Cc" description="Cópia visível aos destinatários" value={cc} onChange={setCc} splitChars={[",",";"," "]} acceptValueOnBlur disabled={busy||checking}/><TagsInput label="Cco" description="Cópia oculta dos demais destinatários" value={bcc} onChange={setBcc} splitChars={[",",";"," "]} acceptValueOnBlur disabled={busy||checking}/></Group>
   <TextInput label="Assunto" value={subject} onChange={e=>setSubject(e.currentTarget.value)} maxLength={500} disabled={busy||checking}/>
   <Select label="Cliente (opcional)" placeholder="Vincular esta conversa a um cliente" data={clients} searchable clearable value={clientId} onChange={setClientId} disabled={busy||checking}/>
   <Group gap={3} aria-label="Formatação do e-mail">
    {commands.map(([command,label,Icon])=><Tooltip key={command} label={label}><ActionIcon variant="subtle" aria-label={label} disabled={busy||checking} onMouseDown={e=>e.preventDefault()} onClick={()=>format(command)}><Icon size={17}/></ActionIcon></Tooltip>)}
    <Popover opened={linkOpen} onChange={setLinkOpen} position="bottom" withArrow><Popover.Target><ActionIcon aria-label="Inserir link" variant="subtle" disabled={busy||checking} onMouseDown={e=>e.preventDefault()} onClick={()=>setLinkOpen(value=>!value)}><IconLink size={17}/></ActionIcon></Popover.Target><Popover.Dropdown><Group><TextInput aria-label="Endereço do link" placeholder="https://..." value={link} onChange={e=>setLink(e.currentTarget.value)}/><Button size="xs" onClick={()=>{try{const url=new URL(link);if(!["https:","http:","mailto:"].includes(url.protocol))throw Error();format("createLink",url.href);setLink("");setLinkOpen(false);}catch{setError("Use um link HTTP, HTTPS ou de e-mail.");}}}>Inserir</Button></Group></Popover.Dropdown></Popover>
    <Tooltip label="Cor do texto"><input type="color" aria-label="Cor do texto" defaultValue="#102a56" disabled={busy||checking} onChange={e=>format("foreColor",e.currentTarget.value)} style={{width:28,height:24,padding:0,border:0,background:"transparent"}}/></Tooltip>
   </Group>
   <div ref={node=>{editor.current=node;if(node&&content.current&&node.innerHTML!==content.current)node.innerHTML=content.current;}} role="textbox" aria-label="Conteúdo do e-mail" aria-multiline="true" contentEditable={!busy&&!checking} suppressContentEditableWarning onInput={remember} onMouseUp={remember} onKeyUp={remember} onBlur={remember} onPaste={event=>{event.preventDefault();const attached=Array.from(event.clipboardData.files);if(attached.length)void upload(attached);else format("insertText",event.clipboardData.getData("text/plain"));}} onDragOver={e=>{if(e.dataTransfer.types.includes("Files"))e.preventDefault();}} onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();void upload(Array.from(e.dataTransfer.files));}}} style={{minHeight:230,maxHeight:420,overflowY:"auto",padding:14,border:"1px solid var(--mantine-color-default-border)",borderRadius:8,outline:"none",fontSize:14,overflowWrap:"anywhere"}}/>
   <AutomaticWritingReview channel="EMAIL" revision={draftRevision} disabled={!opened||busy||checking} capture={()=>captureEditorReview(editor.current)} onApply={(source,segments)=>{applyEditorReview(editor.current,source,segments);selection.current=null;remember();}}/>
   {files.map(file=><Group key={file.id} justify="space-between" wrap="nowrap"><Text size="sm" lineClamp={1}>{file.name} · {(file.size/1024/1024).toFixed(2)} MB</Text><ActionIcon aria-label={"Remover "+file.name} variant="subtle" color="red" disabled={busy||checking} onClick={()=>void remove(file)}><IconTrash size={16}/></ActionIcon></Group>)}
   <Checkbox label="Incluir minha assinatura Fortuno" checked={signature} onChange={e=>setSignature(e.currentTarget.checked)} disabled={busy||checking}/>
   <Group justify="space-between"><Group><Button variant="subtle" color="gray" disabled={busy||checking} leftSection={<IconTrash size={16}/>} onClick={()=>{if(!window.confirm("Descartar esta mensagem não enviada?"))return;setDraft(null);setTo([]);setCc([]);setBcc([]);setSubject("");setFiles([]);setClientId(null);setError("");selection.current=null;content.current="";if(editor.current)editor.current.innerHTML="";onClose();}}>Descartar</Button><FileButton multiple onChange={selected=>void upload(selected)}>{props=><Button {...props} variant="light" leftSection={<IconPaperclip size={17}/>} disabled={!draft||busy||checking}>Anexar arquivos</Button>}</FileButton><Text size="xs" c="dimmed">Até 15 MB por arquivo e 24 MB no total.</Text></Group><Button size="md" leftSection={<IconSend size={18}/>} loading={busy} disabled={!draft} onClick={()=>void send()}>{checking?"Conferir envio":"Enviar"}</Button></Group>
  </Stack>
 </Modal>;
}