"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Alert,Badge,Button,Collapse,Group,Pagination,Paper,Progress,ScrollArea,SegmentedControl,Stack,Table,Text} from "@mantine/core";
import {IconChevronDown,IconChevronUp,IconRefresh} from "@tabler/icons-react";
import type {AuditQueueData,AuditQueueItem,AuditQueueKind} from "./queue-preview-model";
const labels={RUNNING:"Em processamento",QUEUED:"Na fila",WAITING:"Em espera",ATTENTION:"Interrompido"};
const colors={RUNNING:"blue",QUEUED:"gray",WAITING:"orange",ATTENTION:"red"};
const day=(s:string)=>s.slice(0,10).split("-").reverse().join("/");
const time=(s:string)=>new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
export function AuditQueuePreview({team,refreshKey,disabled,onOpen,onQueueChange}:{team:string;refreshKey:number;disabled?:boolean;onOpen:(item:AuditQueueItem)=>void;onQueueChange?:()=>void}){
 const previous=useRef<{scope:string;signature:string}|null>(null);
 const root=useRef<HTMLDivElement>(null),[kind,setKind]=useState<AuditQueueKind>("ALL"),[page,setPage]=useState(1),[expanded,setExpanded]=useState(true),[manual,setManual]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const scope=team+":"+kind+":"+page,[result,setResult]=useState<{scope:string;data:AuditQueueData}|null>(null),data=result?.scope===scope?result.data:null;
 useEffect(()=>{
  let live=true,visible=true,inFlight=false,hasWork=false,timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined;
  const clear=()=>{if(timer)clearTimeout(timer);timer=undefined;};
  async function load(){
   clear();if(!live||inFlight||!visible||document.visibilityState!=="visible")return;inFlight=true;const current=new AbortController();controller=current;setLoading(true);
   try{const response=await fetch("/api/audit/queue?"+new URLSearchParams({team,kind,page:String(page)}),{cache:"no-store",signal:current.signal}),body=await response.json();if(!response.ok)throw Error(body.error||"Não foi possível consultar a fila.");if(!live)return;hasWork=body.counts.audits+body.counts.syncs>0;if(body.total>0&&!body.items.length&&page>1){setPage(1);return;}setResult({scope,data:body});setError("");const signature=JSON.stringify([body.counts,body.items.map((item:AuditQueueItem)=>[item.id,item.auditId,item.status,item.state,item.batchStatus])]),last=previous.current;previous.current={scope,signature};if(last?.scope===scope&&last.signature!==signature)onQueueChange?.();}
   catch(cause){if(live&&!current.signal.aborted)setError(cause instanceof Error?cause.message:"Não foi possível consultar a fila.");}
   finally{inFlight=false;if(live){setLoading(false);if(visible&&document.visibilityState==="visible")timer=setTimeout(()=>void load(),hasWork?30000:60000);}}
  }
  const visibility=()=>{if(document.visibilityState==="visible")void load();else clear();};
  document.addEventListener("visibilitychange",visibility);
  const observer=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??false;if(visible)void load();else clear();});if(root.current)observer.observe(root.current);
  queueMicrotask(()=>void load());return()=>{live=false;clear();controller?.abort();observer.disconnect();document.removeEventListener("visibilitychange",visibility);};
 },[team,kind,page,scope,refreshKey,manual,onQueueChange]);
 const count=data?.counts||result?.data.counts,total=count?(count.audits+count.syncs):0;
 return <Paper ref={root} withBorder radius="lg" p="md" mb="lg"><Stack gap="sm">
  <Group justify="space-between" align="flex-start"><div><Text fw={700} size="sm">Fila de auditorias e sincronizações</Text><Text size="xs" c="dimmed">Fila atual do squad selecionado · períodos informados em cada processo</Text></div><Group gap="xs"><Button size="compact-xs" variant="subtle" leftSection={<IconRefresh size={13}/>} loading={loading} onClick={()=>setManual(n=>n+1)}>Atualizar fila</Button><Button size="compact-xs" variant="subtle" leftSection={expanded?<IconChevronUp size={13}/>:<IconChevronDown size={13}/>} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Recolher":"Expandir"}</Button></Group></Group>
  <Group gap="xs"><Badge variant="light" color="blue">{count?.running??"—"} em processamento</Badge><Badge variant="light" color="gray">{count?.queued??"—"} na fila</Badge><Badge variant="light" color="orange">{count?.waiting??"—"} em espera</Badge><Badge variant="light" color="red">{count?.attention??"—"} interrompido(s)</Badge></Group>
  {error&&<Alert color="orange" p="xs">{error}{data&&" Os dados abaixo são da última consulta concluída."}</Alert>}
  <Collapse expanded={expanded}><Stack gap="sm"><SegmentedControl size="xs" value={kind} onChange={value=>{setPage(1);setKind(value as AuditQueueKind);}} data={[{label:"Tudo",value:"ALL"},{label:`Auditorias${count?" · "+count.audits:""}`,value:"AUDIT"},{label:`Sincronizações${count?" · "+count.syncs:""}`,value:"SYNC"},{label:"Em espera / atenção",value:"ATTENTION"}]}/>
   {!!data?.items.length&&<ScrollArea><Table miw={780} verticalSpacing="sm"><Table.Thead><Table.Tr>{["Cliente / período","Processo","Situação","Progresso",""] .map((label,index)=><Table.Th key={label||index}>{label}</Table.Th>)}</Table.Tr></Table.Thead><Table.Tbody>{data.items.map(item=><Table.Tr key={item.id}><Table.Td style={{maxWidth:250}}><Text size="sm" fw={600} lineClamp={1} title={item.clientName}>{item.clientName}</Text><Text size="xs" c="dimmed">{day(item.periodStart)} a {day(item.periodEnd)}</Text></Table.Td><Table.Td><Text size="xs" fw={550}>{item.mode==="WARM"?"Sincronização":item.mode==="PORTFOLIO"?"Auditoria em lote":"Auditoria"}</Text><Text size="xs" c="dimmed">{item.automatic?"Preparação automática":item.phase==="AI"?"Análise da IA":"Leitura do Conta Azul"}</Text></Table.Td><Table.Td style={{maxWidth:270}}><Badge color={colors[item.state]} variant="light" size="sm">{labels[item.state]}</Badge>{item.nextAttemptAt&&item.state==="WAITING"&&<Text size="xs" c="dimmed" mt={4}>Retomada a partir de {time(item.nextAttemptAt)}</Text>}{item.lastError&&<Text size="xs" c={item.state==="ATTENTION"?"red":"dimmed"} mt={4} lineClamp={2} title={item.lastError}>{item.lastError}</Text>}{item.state==="WAITING"&&item.batchStatus==="PAUSED_BUDGET"&&!item.lastError&&<Text size="xs" c="orange" mt={4}>Aguardando liberação da cota de IA</Text>}</Table.Td><Table.Td style={{minWidth:170,maxWidth:235}}><Group justify="space-between" gap={4}><Text size="xs" c="dimmed" lineClamp={1} title={item.progress?.detail}>{item.progress?.detail||"Aguardando início"}</Text><Text size="xs" fw={700}>{Math.round(item.progress?.percent||0)}%</Text></Group><Progress value={item.progress?.percent||0} size="sm" mt={5} color={colors[item.state]}/></Table.Td><Table.Td><Button size="compact-xs" variant="subtle" disabled={disabled} onClick={()=>onOpen(item)}>Ver cliente</Button></Table.Td></Table.Tr>)}</Table.Tbody></Table></ScrollArea>}
   {data&&!data.items.length&&<Text size="sm" c="dimmed" py="xs">{total?"Nenhum processo neste filtro.":"Nenhuma auditoria ou sincronização na fila deste recorte."}</Text>}
   {!data&&!error&&<Text size="xs" c="dimmed">Carregando fila…</Text>}
   <Group justify="space-between"><Text size="xs" c="dimmed">{data?`${data.total} processo(s) neste filtro · atualizado em ${time(data.generatedAt)}`:""} · atualização automática com este quadro visível</Text>{data&&data.total>data.pageSize&&<Pagination size="xs" value={page} total={Math.ceil(data.total/data.pageSize)} onChange={setPage}/>}<Button component={Link} href="/auditoria/lotes" size="compact-xs" variant="subtle">Abrir auditorias em lote</Button></Group>
  </Stack></Collapse>
 </Stack></Paper>;
}
