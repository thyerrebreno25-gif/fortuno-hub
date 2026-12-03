"use client";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {Alert,Button,Group,Modal,ScrollArea,SegmentedControl,Select,Stack,Text,Textarea,TextInput} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {useEffect,useState} from "react";
import {activityDueDay,operationToday} from "./activity-deadline";
import {activityTransferDay} from "./transfer-model";
type Row={id:string;title:string;updatedAt:string;scheduledDate:string|null;dueAt:string|null;responsibleId:string|null;client:{name:string};responsible:{name:string|null;email:string}|null};
type Operator={id:string;name:string|null;email:string};
const tomorrow=()=>{const date=new Date(operationToday()+"T12:00:00Z");date.setUTCDate(date.getUTCDate()+1);return date.toISOString().slice(0,10);};
export function ActivityTransferDialog({opened,ids,onClose,onTransferred}:{opened:boolean;ids:string[];onClose:()=>void;onTransferred:(ids:string[])=>Promise<void>}){
 const [rows,setRows]=useState<Row[]>([]),[operators,setOperators]=useState<Operator[]>([]),[responsibleId,setResponsibleId]=useState<string|null>(null),[reason,setReason]=useState("");
 const [mode,setMode]=useState("DATE"),[day,setDay]=useState(tomorrow);
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(""),[stale,setStale]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!opened)return;const controller=new AbortController();
  void Promise.resolve().then(async()=>{
   if(controller.signal.aborted)return;setLoading(true);setRows([]);setOperators([]);setResponsibleId(null);setDay(tomorrow());setMode("DATE");setReason("");setError("");setStale(false);
   try{const response=await fetch("/api/operations/activities/transfer",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"preview",activityIds:ids}),signal:controller.signal});const body=await response.json();if(!response.ok)throw Error(body.error||"Não foi possível preparar a transferência.");if(!controller.signal.aborted){setRows(body.activities);setOperators(body.operators);}}
   catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Não foi possível preparar a transferência.");}
   finally{if(!controller.signal.aborted)setLoading(false);}
  });return()=>controller.abort();
 },[opened,ids,retry]);
 const byDate=mode==="DATE",validDay=activityTransferDay.safeParse(day).success,count=rows.filter(row=>byDate?activityDueDay(row)!==day:row.responsibleId!==responsibleId).length;
 async function transfer(){
  if(saving||stale||!count||byDate&&!validDay||!byDate&&!responsibleId)return;
  setSaving(true);setError("");
  try{const response=await fetch("/api/operations/activities/transfer",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...(byDate?{action:"reschedule",day}:{action:"confirm",responsibleId}),reason,activities:rows.map(row=>({id:row.id,updatedAt:row.updatedAt}))})});const body=await response.json();if(!response.ok){if(response.status===409)setStale(true);throw Error(body.error||"Não foi possível transferir.");}const changedIds=byDate?body.rescheduledIds:body.transferredIds;onClose();void onTransferred(changedIds).catch(()=>notifications.show({color:"yellow",message:"Transferência concluída. Atualize a lista para conferir as atividades."}));notifications.show({color:"green",title:byDate?"Data alterada":"Transferência concluída",message:`${changedIds.length} atividade(s) ${byDate?"remanejada(s) para "+day.split("-").reverse().join("/"):"transferida(s)"}.${body.unchanged?` ${body.unchanged} já estava(m) ${byDate?"nesta data":"com este colaborador"}.`:""}`});}
  catch(e){setError(e instanceof Error?e.message:"Não foi possível transferir.");}finally{setSaving(false);}
 }
 return <Modal opened={opened} onClose={()=>!saving&&onClose()} zIndex={400} title={ids.length===1?"Transferir atividade":"Transferir atividades selecionadas"} size="lg" centered closeOnClickOutside={!saving} closeOnEscape={!saving} withCloseButton={!saving}><Stack>
  {error&&<Alert color="red">{error}</Alert>}
  {loading?<FortunoLoading withinPanel variant="panel" label="Preparando atividades…"/>:<>
   <Text size="sm" fw={650}>O que deseja transferir?</Text>
   <SegmentedControl aria-label="Tipo de transferência" fullWidth value={mode} onChange={setMode} disabled={saving||stale} data={[{value:"DATE",label:"Data da atividade"},{value:"RESPONSIBLE",label:"Para outro colaborador"}]}/>
   {byDate?<TextInput type="date" label="Nova data das atividades" required value={day} onChange={event=>setDay(event.currentTarget.value)} disabled={saving||stale} description="Selecione um dia útil. O responsável e o horário de prazo serão mantidos."/>:<Select comboboxProps={{zIndex:450}} label="Transferir para" placeholder="Selecione o colaborador" searchable required data={operators.map(person=>({value:person.id,label:person.name||person.email}))} value={responsibleId} onChange={setResponsibleId} disabled={saving||stale}/>}
   <ScrollArea.Autosize mah={240}><Stack gap="xs">{rows.map(row=><div key={row.id}><Text size="sm" fw={650}>{row.title}</Text><Text size="xs" c="dimmed">{row.client.name} · {row.responsible?.name||row.responsible?.email||"Sem responsável"} · {activityDueDay(row)?.split("-").reverse().join("/")||"Sem data"}</Text></div>)}</Stack></ScrollArea.Autosize>
   <Textarea label="Observação (opcional)" value={reason} onChange={event=>setReason(event.currentTarget.value)} maxLength={1000} disabled={saving} autosize minRows={2}/>
   <Text size="xs" c="dimmed">Cronômetros ativos serão pausados. O tempo já apontado permanece registrado para quem executou a atividade.</Text>
   {byDate&&<Text size="xs" c="dimmed">A mudança vale apenas para as atividades selecionadas. A recorrência das próximas atividades permanece igual.</Text>}
   {rows.length>count&&<Text size="xs" c="dimmed">{rows.length-count} atividade(s) já está(ão) {byDate?"nesta data":"com o colaborador escolhido"}.</Text>}
   <Group justify="flex-end"><Button variant="default" disabled={saving} onClick={onClose}>Cancelar</Button>{(stale||!rows.length)&&<Button variant="light" disabled={saving} onClick={()=>setRetry(value=>value+1)}>Atualizar seleção</Button>}<Button loading={saving} disabled={(byDate?!validDay:!responsibleId)||!count||!rows.length||stale} onClick={()=>void transfer()}>{byDate?"Alterar data de":"Transferir"} {count} atividade(s)</Button></Group>
  </>}
 </Stack></Modal>;
}
