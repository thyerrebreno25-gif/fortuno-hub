"use client";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {OperationAttachmentDropzone} from "./attachment-dropzone";
import {OptimisticMutationQueue} from "./optimistic-mutations";
import {useEffect,useRef,useState} from "react";
import {Alert,Badge,Button,Checkbox,Group,Modal,Paper,Stack,Text,Textarea} from "@mantine/core";
import {IconPaperclip} from "@tabler/icons-react";
type Item={id:string;title:string;mandatory:boolean;completed:boolean;comment:string|null;requiresComment:boolean;requiresAttachment:boolean;allowDisregard:boolean;disregardedAt:string|null;allowedFileTypes:string[]};
type Activity={id:string;title:string;status:string;client:{name:string};process:{requiresAttachment:boolean};checklistItems:Item[];attachments:Array<{id:string;name:string;checklistItemId:string|null}>};
async function read(response:Response){const body=await response.json();if(!response.ok)throw Error(body.error||"Não foi possível atualizar a atividade.");return body;}
export function OperationCompletionDialog({activityId,opened,onClose,onCompleted}:{activityId:string;opened:boolean;onClose:()=>void;onCompleted:()=>void}){
 const [activity,setActivity]=useState<Activity|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[comments,setComments]=useState<Record<string,string>>({});
 const mutations=useRef<{id:string;queue:OptimisticMutationQueue<Activity>}|null>(null);
 const [savingChecks,setSavingChecks]=useState(0);
 const activeId=useRef(activityId);
 useEffect(()=>{activeId.current=activityId;},[activityId]);
 useEffect(()=>{if(!opened)return;const controller=new AbortController();const timer=setTimeout(()=>{setActivity(null);setError("");setComments({});void fetch(`/api/operations/activities/${encodeURIComponent(activityId)}`,{cache:"no-store",signal:controller.signal}).then(read).then(body=>{if(!controller.signal.aborted)setActivity(body.activity);}).catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:"Falha ao carregar checklist.");});},0);return()=>{clearTimeout(timer);controller.abort();};},[opened,activityId]);
 async function patch(input:Record<string,unknown>){
  if(busy||!activity)return;
  const id=activityId,check=input.action==="checklist";
  if(!check&&savingChecks)return;
  if(!mutations.current||mutations.current.id!==id)mutations.current={id,queue:new OptimisticMutationQueue(activity,value=>{if(activeId.current===id)setActivity(value);})};
  const queue=mutations.current.queue;queue.rebase(activity);
  if(check)setSavingChecks(count=>count+1);else setBusy(true);setError("");
  try{await queue.enqueue(value=>check?{...value,checklistItems:value.checklistItems.map(item=>item.id===input.itemId?{...item,completed:Boolean(input.completed)}:item)}:value,async()=>{
   const body=await read(await fetch(`/api/operations/activities/${encodeURIComponent(id)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)}));return body.activity;
  });if(input.action==="complete")onCompleted();}
  catch(cause){if(activeId.current===id)setError(cause instanceof Error?cause.message:"Não foi possível atualizar.");}
  finally{if(check)setSavingChecks(count=>Math.max(0,count-1));else setBusy(false);}
 }
 async function upload(file:File,itemId?:string){if(busy||savingChecks)return;setBusy(true);setError("");try{const form=new FormData();form.set("file",file);if(itemId)form.set("checklistItemId",itemId);await read(await fetch(`/api/operations/activities/${encodeURIComponent(activityId)}/attachments`,{method:"POST",body:form}));const body=await read(await fetch(`/api/operations/activities/${encodeURIComponent(activityId)}`,{cache:"no-store"}));setActivity(body.activity);}catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível anexar o arquivo.");}finally{setBusy(false);}}
 const closed=activity&&["COMPLETED","DISREGARDED"].includes(activity.status);
 const pending=activity?.checklistItems.some(item=>item.mandatory&&!item.disregardedAt&&(!item.completed||item.requiresAttachment&&!activity.attachments.some(file=>file.checklistItemId===item.id)));
 const missingFile=Boolean(activity?.process.requiresAttachment&&!activity.attachments.length);
 const attach=(item?:Item)=><Button component="label" variant="light" size="compact-xs" disabled={busy||Boolean(closed)} leftSection={<IconPaperclip size={13}/>}>Anexar<input hidden type="file" accept={item?.allowedFileTypes.join(",")||undefined} onChange={event=>{const file=event.currentTarget.files?.[0];if(file)void upload(file,item?.id);event.currentTarget.value="";}}/></Button>;
 return <Modal opened={opened} onClose={()=>!busy&&!savingChecks&&onClose()} title="Finalizar atividade" size="lg" zIndex={500} centered><Stack>{error&&<Alert color="red">{error}</Alert>}{!activity?!error&&<FortunoLoading withinPanel variant="panel" label="Carregando"/>:<><div><Text fw={750}>{activity.client.name}</Text><Text c="dimmed" size="sm">{activity.title}</Text></div><Text size="sm">Confira os itens e finalize por aqui. O cronômetro será encerrado na conclusão.</Text>{activity.checklistItems.map(item=><OperationAttachmentDropzone key={item.id} disabled={busy||Boolean(closed)||!item.requiresAttachment||Boolean(item.disregardedAt)} onFiles={async files=>{for(const file of files)await upload(file,item.id);}}><Paper withBorder p="sm"><Stack gap="xs"><Checkbox label={`${item.title}${item.mandatory?" *":""}`} checked={item.completed||Boolean(item.disregardedAt)} disabled={busy||Boolean(closed)||Boolean(item.disregardedAt)} onChange={event=>void patch({action:"checklist",itemId:item.id,completed:event.currentTarget.checked,comment:comments[item.id]??item.comment??"",autoComplete:false})}/>{item.requiresComment&&!item.disregardedAt&&<Textarea label="Comentário obrigatório" value={comments[item.id]??item.comment??""} disabled={busy||Boolean(closed)} onChange={event=>{const value=event.currentTarget.value;setComments(current=>({...current,[item.id]:value}));}}/>}<Group gap="xs">{item.disregardedAt?<Badge color="gray">Desconsiderado</Badge>:item.requiresAttachment&&<>{attach(item)}{item.allowDisregard&&<Button size="compact-xs" variant="subtle" color="gray" disabled={busy||Boolean(closed)} onClick={()=>void patch({action:"disregardChecklist",itemId:item.id})}>Desconsiderar documento</Button>}</>}{activity.attachments.filter(file=>file.checklistItemId===item.id).map(file=><Text size="xs" key={file.id}>{file.name}</Text>)}</Group></Stack></Paper></OperationAttachmentDropzone>)}<OperationAttachmentDropzone disabled={busy||Boolean(closed)} onFiles={async files=>{for(const file of files)await upload(file);}}><Paper withBorder p="sm"><Group><Text size="sm">Anexos da atividade{missingFile?" · obrigatório":""}</Text>{attach()}</Group>{activity.attachments.filter(file=>!file.checklistItemId).map(file=><Text size="xs" key={file.id}>{file.name}</Text>)}</Paper></OperationAttachmentDropzone>{closed&&<Alert color="gray">Esta atividade já foi encerrada.</Alert>}{savingChecks>0&&<Text size="xs" c="dimmed">Salvando checklist…</Text>}<Group justify="flex-end"><Button variant="default" disabled={busy||savingChecks>0} onClick={onClose}>Voltar</Button><Button color="teal" loading={busy} disabled={Boolean(closed||pending||missingFile||savingChecks)} onClick={()=>void patch({action:"complete"})}>Concluir atividade</Button></Group></>}</Stack></Modal>;
}
