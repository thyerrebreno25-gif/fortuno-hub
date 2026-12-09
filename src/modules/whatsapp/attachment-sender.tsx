"use client";
import {ActionIcon,Alert,Button,Group,Image,Modal,Paper,Progress,Select,Stack,Text,Textarea,Tooltip} from "@mantine/core";
import {IconPaperclip,IconTrash,IconUpload} from "@tabler/icons-react";
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {attachmentSelectionProblem,canSubmitAttachments} from "./attachment-access";
import {ImageAnnotationEditor} from "./image-annotation-editor";
import {clipboardAttachmentFiles} from "./clipboard-images";
import {normalizeWhatsAppSpreadsheet} from "./spreadsheet-file";
import {WHATSAPP_COMMENT_IMAGE_ACCEPT,whatsappCommentImageInfo} from "./comment-images";
import {MentionPicker} from "./mention-picker";
import {insertComposerText,type ComposerSelection} from "./composer-text";
import type {MentionTarget} from "./mentions";
import {QuotedMessagePreview} from "./quoted-message";
import type {QuotedMessage} from "./quote-core";
import {createClient} from "@/lib/supabase/client";
import {WHATSAPP_FILE_ACCEPT,WHATSAPP_FILE_COUNT,whatsappFileInfo,reviewWhatsAppFiles} from "./outbound-files";
import styles from "@/app/(platform)/whatsapp/whatsapp.module.css";
type Upload={id:string;file:File;asDocument:boolean;state:"PENDING"|"UPLOADING"|"SENDING"|"SENT"|"FAILED"|"UNCONFIRMED";error?:string};
function ImagePreview({file}:{file:File}){
 const src=useMemo(()=>URL.createObjectURL(file),[file]);useEffect(()=>()=>URL.revokeObjectURL(src),[src]);
 return <Image src={src} alt={file.name} fit="contain" h={300} radius="sm"/>;
}
function VideoPreview({file}:{file:File}){
 const src=useMemo(()=>URL.createObjectURL(file),[file]),[failed,setFailed]=useState(false);useEffect(()=>()=>URL.revokeObjectURL(src),[src]);
 return failed?<Text size="xs" c="dimmed" mt="xs">Prévia indisponível neste navegador. O arquivo original está anexado.</Text>:<video controls playsInline preload="metadata" src={src} onError={()=>setFailed(true)} style={{display:"block",maxWidth:"100%",maxHeight:220,marginTop:8}}><track kind="captions"/></video>;
}
export function WhatsAppAttachmentSender({ticketId,recipient,canSend,sendBusy=false,blockedReason,onSent,children,replyTo,isGroup=false,internal=false,draftText=""}:{ticketId:string;recipient:string;canSend:boolean;sendBusy?:boolean;blockedReason?:string;onSent:()=>void;children:(attachmentButton:ReactNode,busy:boolean)=>ReactNode;replyTo?:QuotedMessage|null;isGroup?:boolean;internal?:boolean;draftText?:string}){
 const [editingImage,setEditingImage]=useState<{id:string;file:File}|null>(null);
 const input=useRef<HTMLInputElement>(null),mounted=useRef(true),active=useRef(false),dragDepth=useRef(0);
 const [files,setFiles]=useState<Upload[]>([]),[opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[dragging,setDragging]=useState(false),[caption,setCaption]=useState("");
 const [selectionError,setSelectionError]=useState("");
 const preparing=useRef(false);const [preparingFiles,setPreparingFiles]=useState(false);
 const captionInput=useRef<HTMLTextAreaElement>(null),mentionTargets=useRef<MentionTarget[]>([]);
 const [selection,setSelection]=useState<ComposerSelection>({start:0,end:0});
 const access={canSend,sendingText:sendBusy,sendingAttachments:busy,reason:blockedReason};
 const captionLocked=busy||files.some(file=>file.state==="SENT"||file.state==="UNCONFIRMED");
 function insertCaption(text:string,range:ComposerSelection){const next=insertComposerText(caption,text,range);if(!next||captionLocked)return;setCaption(next.value);setSelection({start:next.cursor,end:next.cursor});requestAnimationFrame(()=>{captionInput.current?.focus();captionInput.current?.setSelectionRange(next.cursor,next.cursor);});}
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function choose(chosen:File[]){
   if(!chosen.length)return;
   if(preparing.current){setSelectionError("Aguarde a preparação dos anexos antes de adicionar outros arquivos.");return;}
   const problem=attachmentSelectionProblem({...access,sendingAttachments:active.current});if(problem){setSelectionError(problem);return;}
   preparing.current=true;setPreparingFiles(true);setOpened(true);setSelectionError("");
   if(internal&&!files.length)setCaption(draftText);
   const review=reviewWhatsAppFiles(chosen,files.length),accepted:Upload[]=[],errors=[...review.errors];
   try{
    for(const item of review.accepted){
     if(!mounted.current)break;
     try{if(internal)whatsappCommentImageInfo(item.file.name,item.file.size);const file=await normalizeWhatsAppSpreadsheet(item.file);accepted.push({id:crypto.randomUUID(),file,asDocument:item.asDocument,state:"PENDING"});}
     catch(error){errors.push(`${item.file.name}: ${error instanceof Error?error.message:"Não foi possível preparar a planilha."}`);}
    }
    if(mounted.current){setFiles(previous=>[...previous,...accepted]);setSelectionError(errors.join("\n"));}
   }finally{preparing.current=false;if(mounted.current)setPreparingFiles(false);}
 }
 const open=()=>{if(canSend&&!active.current&&!preparing.current)input.current?.click();};
 const update=(id:string,data:Partial<Upload>)=>{if(mounted.current)setFiles(previous=>previous.map(item=>item.id===id?{...item,...data}:item));};
 async function send(){
   if(active.current||preparing.current||!canSubmitAttachments(access))return;
   active.current=true;setBusy(true);
   try{
     const supabase=createClient();
     const endpoint=`/api/whatsapp/${ticketId}/${internal?"comments/media":"media"}`;
     for(const item of files){
       if(!mounted.current)break;
       if(!["PENDING","FAILED"].includes(item.state))continue;
       let sendStarted=false;
       try{
         update(item.id,{state:"UPLOADING",error:undefined});
         const preparation=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"prepare",name:item.file.name,size:item.file.size})});
         const upload=await preparation.json();if(!preparation.ok)throw new Error(upload.error||"Não foi possível preparar o anexo.");
         if(!mounted.current)break;
         const stored=await supabase.storage.from(upload.bucket).uploadToSignedUrl(upload.path,upload.token,item.file,{contentType:upload.mimeType});
         if(stored.error)throw new Error("Não foi possível carregar o arquivo. Tente novamente.");
         if(!mounted.current)break;
         update(item.id,{state:"SENDING"});sendStarted=true;
         const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"send",uploadId:upload.uploadId,caption,...(!internal?{mentionTargets:mentionTargets.current,asDocument:item.asDocument,replyToMessageId:replyTo?.id}:{})})});
         const body=await response.json();if(!response.ok)throw new Error(body.error||(internal?"Salvamento sem confirmação. Confira o comentário.":"Envio sem confirmação. Confira a conversa."));
         update(item.id,{state:"SENT"});onSent();
       }catch(error){update(item.id,{state:sendStarted?"UNCONFIRMED":"FAILED",error:error instanceof Error?error.message:internal?"Falha ao salvar a imagem no comentário.":"Falha ao enviar o anexo."});break;}
     }
   }finally{active.current=false;if(mounted.current)setBusy(false);}
 }
 const attachmentLabel=internal?"Anexar imagem ao comentário":"Anexar arquivo";
 const attachmentButton=<Tooltip label={attachmentLabel}><ActionIcon variant="subtle" aria-label={attachmentLabel} disabled={!canSend||busy||preparingFiles} loading={preparingFiles} onClick={open}><IconPaperclip size={20}/></ActionIcon></Tooltip>;
 const pending=files.some(file=>["PENDING","FAILED"].includes(file.state));
 const labels={PENDING:internal?"Pronto para salvar":"Pronto para enviar",UPLOADING:"Carregando arquivo…",SENDING:internal?"Salvando comentário…":"Enviando ao WhatsApp…",SENT:internal?"Comentário salvo":"Enviado",FAILED:"Falha no upload",UNCONFIRMED:internal?"Salvamento sem confirmação · confira o comentário antes de repetir":"Envio sem confirmação · confira a conversa antes de repetir"};
 return <div className={styles.attachmentDropZone} onPaste={event=>{const attachments=clipboardAttachmentFiles(event.clipboardData);if(attachments.length){event.preventDefault();event.stopPropagation();void choose(attachments);}}} onDragEnter={event=>{if(event.dataTransfer.types.includes("Files")){event.preventDefault();dragDepth.current++;if(canSend&&!busy)setDragging(true);}}} onDragOver={event=>{if(event.dataTransfer.types.includes("Files")){event.preventDefault();event.dataTransfer.dropEffect=canSend&&!busy?"copy":"none";}}} onDragLeave={event=>{event.preventDefault();if(--dragDepth.current<=0){dragDepth.current=0;setDragging(false);}}} onDrop={event=>{if(!event.dataTransfer.types.includes("Files"))return;event.preventDefault();dragDepth.current=0;setDragging(false);void choose(Array.from(event.dataTransfer.files));}}>
   <ImageAnnotationEditor file={editingImage?.file||null} onClose={()=>setEditingImage(null)} onSave={file=>{if(editingImage)update(editingImage.id,{file,state:"PENDING",error:undefined});setEditingImage(null);}}/>
   <input hidden ref={input} type="file" aria-label={internal?"Selecionar imagens do comentário":"Selecionar anexos do WhatsApp"} accept={internal?WHATSAPP_COMMENT_IMAGE_ACCEPT:WHATSAPP_FILE_ACCEPT} multiple onChange={event=>{void choose(Array.from(event.currentTarget.files||[]));event.currentTarget.value="";}}/>
   {children(attachmentButton,busy)}
   {!opened&&selectionError&&<Alert color="red" mt="xs" withCloseButton onClose={()=>setSelectionError("")}>{selectionError}</Alert>}
   {dragging&&<div className={styles.attachmentDropOverlay}><IconUpload size={34}/><strong>Solte os arquivos aqui</strong><span>Você poderá revisar antes de enviar</span></div>}
   <Modal opened={opened} onClose={()=>{if(!busy&&!preparingFiles){setOpened(false);setFiles([]);setCaption("");setSelectionError("");mentionTargets.current=[];setSelection({start:0,end:0});}}} title={internal?"Imagem no comentário interno":"Enviar anexos"} size="lg" centered closeOnClickOutside={!busy&&!preparingFiles} closeOnEscape={!busy&&!preparingFiles} withCloseButton={!busy&&!preparingFiles}>
    <Stack>{preparingFiles&&<Text size="sm" role="status">{internal?"Preparando imagens do comentário…":"Preparando anexos e reconhecendo o formato da planilha…"}</Text>}{sendBusy&&<Alert color="blue">A mensagem anterior está sendo enviada. Você pode preparar os anexos e enviá-los assim que esse envio terminar.</Alert>}{internal&&<Alert color="yellow">Comentário interno · somente a equipe vê. Esta imagem não será enviada ao cliente.</Alert>}<Text size="sm">{internal?"Conversa:":"Para:"} <strong>{recipient}</strong></Text>{replyTo&&<QuotedMessagePreview quote={replyTo}/>}<Text size="xs" c="dimmed">{internal?"Até 10 imagens, com até 25 MB cada. Confira a prévia e clique em Salvar comentário com imagem.":"Até 10 arquivos, com até 25 MB cada. O envio ocorre somente ao clicar em Enviar anexos."}</Text>
     {selectionError&&<Alert color="red" title="Alguns arquivos não foram anexados" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{selectionError}</Alert>}
     {files.map(item=>{const info=whatsappFileInfo(item.file.name,item.file.size);return <Paper key={item.id} withBorder radius="md" p="sm"><Group wrap="nowrap" align="flex-start"><div style={{flex:1,minWidth:0}}><Text fw={650} size="sm" style={{overflowWrap:"anywhere"}}>{item.file.name}</Text><Text size="xs" c="dimmed">{(item.file.size/1024/1024).toLocaleString("pt-BR",{maximumFractionDigits:2})} MB · {labels[item.state]}</Text>{info.type==="image"&&<><ImagePreview file={item.file}/><Button mt="xs" variant="light" size="xs" disabled={busy||!["PENDING","FAILED"].includes(item.state)} onClick={()=>setEditingImage({id:item.id,file:item.file})}>Editar imagem · setas e marcações</Button></>} {info.type==="video"&&<VideoPreview file={item.file}/>} {info.videoAsDocument?<Text size="xs" c="dimmed" mt="xs">Este vídeo será enviado como documento, preservando o arquivo original. Para enviar como vídeo reproduzível no WhatsApp, use MP4 compatível.</Text>:!internal&&info.type!=="document"&&<Select label="Enviar como" size="xs" mt="xs" value={item.asDocument?"document":info.type} disabled={busy||["SENT","UNCONFIRMED"].includes(item.state)} data={[{value:info.type,label:info.type==="image"?"Imagem":info.type==="video"?"Vídeo":"Áudio"},{value:"document",label:"Documento (arquivo original)"}]} onChange={value=>update(item.id,{asDocument:value==="document"})}/>} {item.error&&<Alert color="red" mt="xs">{item.error}</Alert>}{["UPLOADING","SENDING"].includes(item.state)&&<Progress animated value={item.state==="UPLOADING"?40:85} mt="xs"/>}</div><ActionIcon variant="subtle" color="gray" aria-label={`Remover ${item.file.name}`} disabled={busy||item.state==="SENT"||item.state==="UNCONFIRMED"} onClick={()=>setFiles(previous=>previous.filter(file=>file.id!==item.id))}><IconTrash size={17}/></ActionIcon></Group></Paper>;})}
     <Textarea ref={captionInput} label={internal?"Comentário (opcional)":"Legenda (opcional)"} placeholder={internal?"Escreva um comentário para a equipe":isGroup?"Escreva uma mensagem e use @ para mencionar":"Escreva uma mensagem para acompanhar os arquivos"} maxLength={5000} value={caption} onChange={event=>{setCaption(event.currentTarget.value);setSelection({start:event.currentTarget.selectionStart,end:event.currentTarget.selectionEnd});}} onSelect={event=>setSelection({start:event.currentTarget.selectionStart,end:event.currentTarget.selectionEnd})} disabled={captionLocked}/>
     {!internal&&isGroup&&!captionLocked&&<Group gap="xs"><MentionPicker ticketId={ticketId} value={caption} selection={selection} onInsert={insertCaption} onMention={target=>{mentionTargets.current=[...mentionTargets.current.filter(row=>row.name!==target.name),target].slice(-50);}}/><Text size="xs" c="dimmed">Mencionar participante na legenda</Text></Group>}
     <Group justify="space-between"><Button variant="subtle" leftSection={<IconPaperclip size={16}/>} onClick={open} disabled={busy||preparingFiles||files.length>=WHATSAPP_FILE_COUNT}>{internal?"Adicionar imagens":"Adicionar arquivos"}</Button><Button leftSection={<IconUpload size={16}/>} onClick={()=>void send()} loading={busy} disabled={preparingFiles||!canSubmitAttachments(access)||!pending}>{internal?"Salvar comentário com imagem":"Enviar anexos"}</Button></Group>
    </Stack>
   </Modal>
 </div>;
}
