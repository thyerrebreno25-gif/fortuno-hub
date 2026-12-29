"use client";
import {useEffect,useRef,useState} from "react";
import {Badge,Button,Group,Paper,Progress,ScrollArea,Stack,Text} from "@mantine/core";
import {IconShieldCheck} from "@tabler/icons-react";
import {checkAllMcpConnections,mcpCheckTotals,type McpCheckClient,type McpCheckResult} from "./bulk-check";
export const MCP_CHECK_STATES={QUEUED:{label:"Na fila",color:"gray"},CHECKING:{label:"Conferindo",color:"blue"},WAITING:{label:"Aguardando limite",color:"orange"},SUCCESS:{label:"Conferido",color:"teal"},FAILED:{label:"Falhou",color:"red"},SKIPPED:{label:"Não conferido",color:"gray"}} as const;
export function McpBulkCheckPanel({clients,disabled,onBusyChange,onResult,onFinish}:{clients:McpCheckClient[];disabled:boolean;onBusyChange:(busy:boolean)=>void;onResult:(result:McpCheckResult)=>void;onFinish:()=>Promise<void>}){
 const [results,setResults]=useState<McpCheckResult[]>([]),[running,setRunning]=useState(false),[stopping,setStopping]=useState(false);
 const control=useRef<{stopped:boolean}|null>(null);
 const finish=useRef(onFinish);
 useEffect(()=>{finish.current=onFinish;},[onFinish]);
 useEffect(()=>()=>{if(control.current)control.current.stopped=true;control.current=null;},[]);
 useEffect(()=>{if(!running)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[running]);
 async function start(){
  if(control.current||disabled||!clients.length)return;
  const queue=clients.map(c=>({...c,policy:{...c.policy}})),run={stopped:false};control.current=run;setRunning(true);setStopping(false);onBusyChange(true);
  setResults(queue.map(c=>({clientId:c.id,name:c.name,state:"QUEUED",detail:"Aguardando conferência."})));
  try{await checkAllMcpConnections(queue,{stopped:()=>run.stopped,onResult:result=>{if(control.current!==run)return;setResults(previous=>previous.map(r=>r.clientId===result.clientId?result:r));onResult(result);}});}
  finally{if(control.current===run){control.current=null;try{await finish.current();}finally{setRunning(false);onBusyChange(false);}}}
 }
 const totals=mcpCheckTotals(results),active=results.find(r=>r.state==="CHECKING"||r.state==="WAITING");
 return <Paper withBorder radius="lg" p="md"><Stack gap="sm"><Group justify="space-between" align="center"><div><Text fw={700}>Conferir todas as conexões</Text><Text size="sm" c="dimmed">Toda a carteira ({clients.length} clientes), incluindo outras páginas e independentemente dos filtros.</Text></div><Group gap="xs">{running&&<Button variant="default" disabled={stopping} onClick={()=>{if(control.current)control.current.stopped=true;setStopping(true);}}>{stopping?"Interrompendo…":"Interromper fila"}</Button>}<Button leftSection={<IconShieldCheck size={16}/>} loading={running} disabled={disabled||!clients.length} onClick={()=>void start()}>Conferir todos</Button></Group></Group>
 <Text size="xs" c="dimmed">A conferência valida a conexão e o CNPJ, sem auditoria ou IA. Contas desconectadas, pausadas ou sem CNPJ válido são sinalizadas. Os limites internos também são respeitados. Mantenha esta área aberta até terminar.</Text>
 {results.length>0&&<><Group justify="space-between"><Text size="sm" fw={600}>{running?(stopping?"Interrompendo após o cliente atual":active?active.name:"Conferindo carteira"):totals.finished<totals.total?"Conferência interrompida":"Conferência concluída"}</Text><Text size="sm">{totals.finished}/{totals.total} processados</Text></Group><Progress animated={running} value={totals.total?totals.finished/totals.total*100:0}/><Group gap="xs"><Badge color="teal" variant="light">{totals.success} conferidos</Badge><Badge color="red" variant="light">{totals.failed} com falha</Badge><Badge color="gray" variant="light">{totals.skipped} não conferidos</Badge>{!running&&totals.finished<totals.total&&<Badge color="orange" variant="light">{totals.total-totals.finished} aguardando nova conferência</Badge>}</Group><details><summary style={{cursor:"pointer",fontSize:13}}>Ver resultado por cliente</summary><ScrollArea.Autosize mah={280} mt="xs"><Stack gap={0}>{results.map(result=>{const state=MCP_CHECK_STATES[result.state];return <Group key={result.clientId} justify="space-between" wrap="nowrap" py="sm" style={{borderBottom:"1px solid var(--mantine-color-default-border)"}}><div><Text size="sm" fw={600}>{result.name}</Text><Text size="xs" c="dimmed">{result.state==="QUEUED"&&!running?"Não foi conferido neste lote.":result.detail}</Text></div><Badge color={state.color} variant="light" style={{flexShrink:0}}>{result.state==="QUEUED"&&!running?"Não iniciado":state.label}</Badge></Group>;})}</Stack></ScrollArea.Autosize></details></>}
 </Stack></Paper>;
}
