"use client";
import {useCallback,useEffect,useState} from "react";
import {Alert,Badge,Button,Group,Pagination,ScrollArea,Stack,Table,Text} from "@mantine/core";
import {AUDIT_PILOT_CLIENT_ID} from "./pilot-policy";
import type {PilotReading} from "./server/pilot-reading";
import type {PilotAIReview} from "./pilot-model";
import styles from "./portfolio.module.css";
const money=(value:number)=>(value/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const assessment={SUPPORTED:{label:"Sustentado pelos títulos",color:"blue"},NEEDS_DOCUMENT:{label:"Conferir documento",color:"orange"},LIKELY_FALSE_POSITIVE:{label:"Possível falso positivo",color:"gray"}};
export function AuditPilotPanel(props:{auditId:string;clientId:string;role:string;completed:boolean;onBusyChange:(busy:boolean)=>void}){
 if(props.role!=="MASTER"||props.clientId!==AUDIT_PILOT_CLIENT_ID)return null;
 return <PilotPanel key={props.auditId} {...props}/>;
}
function PilotPanel({auditId,completed,onBusyChange}:{auditId:string;completed:boolean;onBusyChange:(busy:boolean)=>void}){
 const [reading,setReading]=useState<PilotReading|null>(null),[review,setReview]=useState<PilotAIReview|null>(null),[busy,setBusy]=useState(""),[error,setError]=useState(""),[page,setPage]=useState(1),[cached,setCached]=useState(false);
 const load=useCallback(async()=>{const response=await fetch(`/api/audit/${auditId}/pilot`,{cache:"no-store"}),body=await response.json();if(!response.ok)throw Error(body.error||"Não foi possível abrir o piloto.");setReading(body.reading);setReview(body.review);},[auditId]);
 useEffect(()=>{let alive=true;const timer=setTimeout(()=>{if(alive)void load().catch(cause=>{if(alive)setError(cause.message);});},0);return()=>{alive=false;clearTimeout(timer);};},[load]);
 useEffect(()=>{onBusyChange(Boolean(busy));return()=>onBusyChange(false);},[busy,onBusyChange]);
 async function run(action:"READ"|"ANALYZE"){
  setBusy(action);setError("");try{const response=await fetch(`/api/audit/${auditId}/pilot`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action})}),body=await response.json();if(!response.ok)throw Error(body.error||"Não foi possível concluir o piloto.");setReading(body.reading);setReview(body.review);setCached(Boolean(body.cached));}catch(cause){setError(cause instanceof Error?cause.message:"O piloto não foi concluído.");}finally{setBusy("");}
 }
 const sources=(refs:string[])=>reading?.rows.filter(r=>refs.includes(r.ref))||[];
 return <div className={`${styles.panel} ${styles.panelBody}`}><Stack gap="md">
  <Group justify="space-between"><div><Text fw={650}>Piloto de IA · HB Rodrigues</Text><Text size="xs" c="dimmed" mt={4}>Parecer preliminar, separado das validações e do checklist. Nenhum lançamento ou apontamento é alterado automaticamente.</Text></div><Badge color="orange" variant="light">Restrito ao Master</Badge></Group>
  <Group><Button size="sm" variant="light" disabled={Boolean(busy)||completed} loading={busy==="READ"} onClick={()=>void run("READ")}>1. Conferir leitura completa</Button><Button size="sm" disabled={!reading||Boolean(busy)||completed} loading={busy==="ANALYZE"} onClick={()=>void run("ANALYZE")}>2. Analisar dados com IA</Button>{cached&&<Text size="xs" c="dimmed">Resultado preservado reutilizado.</Text>}</Group>
  {busy&&<Alert color="blue">{busy==="READ"?"Comparando duas leituras do Conta Azul, com paginações diferentes, registros e valores. Aguarde sem iniciar outra análise.":"A IA está lendo a base conferida e avaliando os apontamentos. A leitura salva será mantida se houver falha."}</Alert>}
  {error&&<Alert color="red" title="Piloto não concluído">{error}</Alert>}
  {reading&&<><Group justify="space-between"><Text fw={600} size="sm">Leitura conferida · {reading.start.split("-").reverse().join("/")} a {reading.end.split("-").reverse().join("/")}</Text><Badge color="teal" variant="light">Duas leituras coincidiram</Badge></Group><Text size="xs" c="dimmed">Consultado em {new Date(reading.readAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} · {reading.pages.primary.length} páginas principais e {reading.pages.control.length} páginas de controle · nenhum registro descartado.</Text>
   <ScrollArea><Table className={styles.table} miw={650}><Table.Thead><Table.Tr>{["Base / direção","Registros","Valor dos títulos","Pago / recebido informado","Saldo em aberto informado"].map(t=><Table.Th key={t}>{t}</Table.Th>)}</Table.Tr></Table.Thead><Table.Tbody>{([["Mês · A pagar","currentPayable"],["Mês · A receber","currentReceivable"],["Histórico · A pagar","historyPayable"],["Histórico · A receber","historyReceivable"]] as const).map(([label,key])=><Table.Tr key={key}><Table.Td>{label}</Table.Td><Table.Td>{reading.totals[key].count}</Table.Td><Table.Td>{money(reading.totals[key].totalCents)}</Table.Td><Table.Td>{money(reading.totals[key].paidCents)}</Table.Td><Table.Td>{money(reading.totals[key].outstandingCents)}</Table.Td></Table.Tr>)}</Table.Tbody></Table></ScrollArea>
   <details><summary style={{cursor:"pointer",fontSize:12,fontWeight:600}}>Ver os {reading.rows.length} títulos e campos recebidos</summary><ScrollArea mt="sm"><Table className={styles.table} miw={800}><Table.Thead><Table.Tr>{["Base","Direção","Descrição","Vencimento","Competência","Categoria","Valor","Em aberto"].map(t=><Table.Th key={t}>{t}</Table.Th>)}</Table.Tr></Table.Thead><Table.Tbody>{reading.rows.slice((page-1)*20,page*20).map(r=><Table.Tr key={r.ref}><Table.Td>{r.period==="CURRENT"?"Mês":"Histórico"}</Table.Td><Table.Td>{r.flow==="PAYABLE"?"A pagar":"A receber"}</Table.Td><Table.Td>{r.description}</Table.Td><Table.Td>{r.dueDate}</Table.Td><Table.Td>{r.competenceDate||"Não informado"}</Table.Td><Table.Td>{r.categories.join(" / ")||"Não informada"}</Table.Td><Table.Td>{money(Math.round(r.total*100))}</Table.Td><Table.Td>{money(Math.round(r.outstanding*100))}</Table.Td></Table.Tr>)}</Table.Tbody></Table></ScrollArea>{reading.rows.length>20&&<Pagination mt="sm" size="sm" value={page} onChange={setPage} total={Math.ceil(reading.rows.length/20)}/>}</details>
  </>}
  {review&&<><Group justify="space-between" mt="sm"><Text fw={650}>Parecer da IA · revisão do gestor necessária</Text><Badge variant="light">{review.analyzedRows} registros analisados</Badge></Group><Text size="sm" style={{whiteSpace:"pre-wrap"}}>{review.summary}</Text><Text size="xs" c="dimmed">Modelo informado pelo provedor: {review.model} · {review.inputTokens??"—"} tokens de entrada e {review.outputTokens??"—"} de saída.</Text>
   {review.ruleReviews.map(r=><div className={styles.historyRow} key={r.ruleId}><Badge variant="light" color={assessment[r.assessment].color}>{assessment[r.assessment].label}</Badge><Text size="sm" mt="xs">{r.reason}</Text><Text size="xs" c="dimmed" mt="xs">Evidências: {sources(r.entryRefs).map(s=>`${s.description} · ${s.dueDate} · ${money(Math.round(s.total*100))}`).join("; ")}</Text></div>)}
   {review.points.map((p,i)=><div className={styles.historyRow} key={i}><Text fw={600} size="sm">{p.title}</Text><Text size="sm" mt={5}>{p.reason}</Text><Text size="xs" mt="xs"><strong>Conferir:</strong> {p.nextCheck}</Text><Text size="xs" c="dimmed" mt={5}>{sources(p.entryRefs).map(s=>`${s.description} · ${s.dueDate}`).join("; ")}</Text></div>)}
  </>}
  {(reading||review)&&<Text size="xs" c="dimmed" style={{whiteSpace:"pre-wrap"}}>{[...(reading?.limitations||[]),...(review?.limitations||[])].map(t=>"• "+t).join("\n")}</Text>}
 </Stack></div>;
}
