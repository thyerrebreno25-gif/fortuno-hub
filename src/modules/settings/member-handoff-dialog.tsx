"use client";
import {useEffect,useState} from "react";
import {Alert,Badge,Button,Group,Modal,Paper,ScrollArea,Select,SimpleGrid,Stack,Text} from "@mantine/core";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {hasMemberWork,type HandoffPerson,type MemberHandoffPreview} from "./member-handoff-model";
export type MemberHandoffTarget={mode:"TRANSFER"|"DEACTIVATE"|"REMOVE";sourceUserId?:string;memberId?:string;active?:boolean};
type Data={sources:HandoffPerson[];replacements:HandoffPerson[];preview:MemberHandoffPreview|null};
export function MemberHandoffDialog({target,onClose,onDone}:{target:MemberHandoffTarget;onClose:()=>void;onDone:(message:string)=>void}){
 const [source,setSource]=useState<string|null>(target.sourceUserId||null),[replacement,setReplacement]=useState<string|null>(null),[data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[refresh,setRefresh]=useState(0);
 useEffect(()=>{const abort=new AbortController();queueMicrotask(()=>{if(!abort.signal.aborted){setLoading(true);setError("");setData(null);}});void fetch("/api/settings/member-handoff"+(source?"?sourceUserId="+encodeURIComponent(source):""),{cache:"no-store",signal:abort.signal}).then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.error);if(!abort.signal.aborted)setData(body);}).catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:"Não foi possível conferir a carteira.");}).finally(()=>{if(!abort.signal.aborted)setLoading(false);});return()=>abort.abort();},[source,refresh]);
 const preview=data?.preview,hasWork=preview&&hasMemberWork(preview.counts),title=target.mode==="TRANSFER"?"Transferir carteira e atividades":target.mode==="REMOVE"?"Remover acesso e transferir responsabilidades":"Inativar e transferir responsabilidades";
 async function confirm(){
  if(!preview||busy||hasWork&&!replacement)return;setBusy(true);setError("");
  const handoff=replacement?{replacementUserId:replacement,version:preview.version}:undefined;
  try{
   const url=target.mode==="TRANSFER"?"/api/settings/member-handoff":`/api/settings/members/${encodeURIComponent(target.memberId!)}${target.mode==="DEACTIVATE"?"/status":""}`;
   const body=target.mode==="TRANSFER"?{sourceUserId:source,...handoff}:target.mode==="DEACTIVATE"?{active:false,expectedActive:target.active!==false,handoff}:{handoff};
   const response=await fetch(url,{method:target.mode==="TRANSFER"?"POST":target.mode==="DEACTIVATE"?"PATCH":"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),result=await response.json();if(!response.ok)throw Error(result.error);
   const prefix=target.mode==="DEACTIVATE"?"Colaborador inativado. ":target.mode==="REMOVE"?"Acesso removido. ":"";
   onDone(prefix+(result.transfer?`${result.transfer.counts.activities} atividades pendentes, ${result.transfer.counts.routines} rotinas e ${result.transfer.counts.clients} clientes transferidos para ${result.transfer.replacementName}. Histórico preservado.`:"Sem responsabilidades pendentes. Histórico preservado."));
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível transferir. Nenhuma alteração foi concluída.");}finally{setBusy(false);}
 }
 return <Modal opened onClose={()=>{if(!busy)onClose();}} title={title} centered size="lg" closeOnClickOutside={!busy} closeOnEscape={!busy}><Stack>
  <Text size="sm" c="dimmed">Transfere as tarefas abertas, pausadas, em andamento e impedidas, as rotinas e a carteira de contas a pagar, a receber e responsabilidade geral. Conclusões, autores, anexos, justificativas e tempos anteriores permanecem no histórico.</Text>
  {error&&<Alert color="red">{error}<Button size="xs" variant="subtle" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Atualizar conferência</Button></Alert>}
  {target.mode==="TRANSFER"&&<Select label="Colaborador de origem" placeholder="Inclui inativos e usuários removidos com pendências" searchable value={source} onChange={id=>{setSource(id);setReplacement(null);}} disabled={busy} data={(data?.sources||[]).map(p=>({value:p.id,label:p.name+(p.removed?" · acesso removido":p.active===false?" · inativo":"")}))}/>}
  {loading?<FortunoLoading withinPanel variant="panel" label="Conferindo responsabilidades"/>:preview&&<>
   <Group justify="space-between"><Text fw={700}>{preview.source.name}</Text>{preview.source.removed&&<Badge color="orange">Acesso já removido</Badge>}</Group>
   <SimpleGrid cols={3}>{[{label:"Tarefas pendentes",value:preview.counts.activities},{label:"Rotinas",value:preview.counts.routines},{label:"Clientes",value:preview.counts.clients}].map(c=><Paper key={c.label} withBorder p="sm"><Text size="xs" c="dimmed">{c.label}</Text><Text size="xl" fw={800}>{c.value}</Text></Paper>)}</SimpleGrid>
   <Text size="sm">Contas a pagar: {preview.counts.payable} · A receber: {preview.counts.receivable} · Geral: {preview.counts.general}</Text>
   {preview.counts.runningTimers>0&&<Alert color="yellow">{preview.counts.runningTimers} cronômetro(s) será(ão) pausado(s), preservando o tempo do colaborador anterior.</Alert>}
   {hasWork?<Select label="Novo responsável" placeholder="Escolha um colaborador ativo" searchable required value={replacement} onChange={setReplacement} disabled={busy} data={(data?.replacements||[]).filter(p=>p.id!==source).map(p=>({value:p.id,label:p.name}))}/>:<Alert color="teal">Não há atividades pendentes, rotinas ou clientes para transferir.</Alert>}
   {preview.clients.length>0&&<details><summary>Conferir clientes e responsabilidades ({preview.clients.length})</summary><ScrollArea mah={200}><Stack gap="xs" mt="xs">{preview.clients.map(c=><Text key={c.id} size="sm">{c.name} · {[c.payable&&"A pagar",c.receivable&&"A receber",c.general&&"Geral"].filter(Boolean).join(" / ")}</Text>)}</Stack></ScrollArea></details>}
  </>}
  <Group justify="flex-end"><Button variant="default" disabled={busy} onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={loading||!preview||Boolean(hasWork&&!replacement)||target.mode==="TRANSFER"&&!hasWork} color={target.mode==="REMOVE"?"red":target.mode==="DEACTIVATE"?"orange":"blue"} onClick={()=>void confirm()}>{target.mode==="REMOVE"?"Transferir e remover acesso":target.mode==="DEACTIVATE"?"Confirmar inativação":"Confirmar transferência"}</Button></Group>
 </Stack></Modal>;
}
