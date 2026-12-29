"use client";
import {useEffect,useState} from "react";
import {Badge,Button,Group,Pagination,Paper,ScrollArea,Stack,Table,Text} from "@mantine/core";
import {AuditAttention} from "./attention";
type Row={kind:string;sourceId:string;savedAt:string;clientName:string|null;status:string|null;from:string|null;to:string|null};
const labels:Record<string,string>={AUDIT_BEFORE_MCP:"Auditoria preservada",AUDIT_MCP_PILOT:"Base MCP",AUDIT_MCP_BALANCES:"Saldos MCP",AUDIT_MCP_COMPARE:"Conferência MCP",AUDIT_MCP_REVIEW:"Parecer da IA"};
const day=(v:string|null)=>v?v.slice(0,10).split("-").reverse().join("/"):"—";
export default function AuditArchiveWorkspace(){
 const [data,setData]=useState<{rows:Row[];total:number}|null>(null),[page,setPage]=useState(1),[error,setError]=useState("");
 useEffect(()=>{const abort=new AbortController();void fetch("/api/audit/archive?page="+page,{cache:"no-store",signal:abort.signal}).then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.error);if(!abort.signal.aborted){setData(body);setError("");}}).catch(e=>{if(!abort.signal.aborted)setError(e.message);});return()=>abort.abort();},[page]);
 return <Stack><Group justify="space-between"><Text fw={700}>Histórico preservado</Text><Group><Badge variant="light">{data?.total??"—"} registros</Badge><AuditAttention items={error?[error]:[]}/></Group></Group><Paper withBorder radius="lg"><ScrollArea><Table miw={750} verticalSpacing="md"><Table.Thead><Table.Tr>{["Cliente","Registro","Período","Preservado em",""] .map((t,i)=><Table.Th key={i}>{t}</Table.Th>)}</Table.Tr></Table.Thead><Table.Tbody>{data?.rows.map(row=><Table.Tr key={row.kind+row.sourceId}><Table.Td><Text fw={600} size="sm">{row.clientName||"Validação MCP"}</Text></Table.Td><Table.Td>{labels[row.kind]||row.kind}</Table.Td><Table.Td>{day(row.from)} a {day(row.to)}</Table.Td><Table.Td>{day(row.savedAt)}</Table.Td><Table.Td><Button component="a" variant="light" size="xs" href={"/api/audit/archive?"+new URLSearchParams({kind:row.kind,sourceId:row.sourceId})}>Baixar evidências</Button></Table.Td></Table.Tr>)}{data&&!data.rows.length&&<Table.Tr><Table.Td colSpan={5}><Text c="dimmed" size="sm">Nenhum registro preservado neste recorte.</Text></Table.Td></Table.Tr>}</Table.Tbody></Table></ScrollArea></Paper><Pagination total={Math.max(1,Math.ceil((data?.total||0)/30))} value={page} onChange={setPage}/></Stack>;
}
