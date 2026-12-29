"use client";
import {Badge,Button,Group,Paper,Progress,Stack,Text} from "@mantine/core";
import {AuditAttention} from "./attention";
import {auditItemProgress} from "./batch-progress";
import {statementRequiredMessage} from "./statement-policy";
export type AuditJob={id:string;status:string;mode:string;items?:Array<{closingPending?:import("./closing-pending").ClosingPending|null;phase?:string;progress?:{percent:number;detail:string};nextAttemptAt?:string|null;auditId:string|null;status:string;recordCount:number;segmentCount:number;segmentsDone:number;lastError:string|null;readAt:string|null;balanceCoverage?:{date:string;total:number;confirmed:number;unavailable:number;reasons:string[]}|null}>};

export function jobAwaitsStatement(job:AuditJob|null){return job?.mode!=="WARM"&&!!job?.items?.some(item=>item.status==="FAILED"&&statementRequiredMessage(item.lastError));}
export function AuditJobNotice({job,statementRequested,error,onImport,onResume}:{job:AuditJob|null;statementRequested:boolean;error:string;onImport:()=>void;onResume:()=>void}){
 if(!job&&!statementRequested&&!error)return null;
 const attention=[error,...(job?.items||[]).map(i=>i.lastError||"")].filter(Boolean);
 if(job?.status==="PAUSED_BUDGET")attention.push("A IA aguarda a liberação da cota. A análise permanece pendente.");
 if(statementRequested||jobAwaitsStatement(job))attention.push("A leitura anterior precisa ser retomada pelo MCP.");
 const item=job?.items?.[0],progress=item?auditItemProgress({...item,phase:item.phase||"READ",progress:item.progress?{...item.progress,stage:"READING"}:undefined}):null,done=job&&["READY_REVIEW","SENT"].includes(job.status);
 return <Paper withBorder radius="lg" p="md"><Stack gap="xs"><Group justify="space-between"><Group gap="sm"><Badge variant="light" color={attention.length?"orange":done?"teal":"blue"}>{job?.mode==="WARM"?"Sincronização MCP":done?"MCP + IA concluídos":"MCP + IA"}</Badge><Text size="sm">{job?.status==="PAUSED_BUDGET"?"Aguardando cota da IA":statementRequested||jobAwaitsStatement(job)?"Leitura MCP pendente":progress?.detail||"Aguardando leitura"}</Text></Group><Group gap="xs">{progress&&<Text size="sm" fw={700}>{Math.round(progress.percent)}%</Text>}<AuditAttention items={attention}>{attention.length>0&&<Group><Button size="sm" onClick={onResume}>Retomar processamento</Button>{(statementRequested||jobAwaitsStatement(job))&&<Button variant="default" size="sm" onClick={onImport}>Importar extrato</Button>}</Group>}</AuditAttention></Group></Group>{progress&&!done&&<Progress size="sm" value={progress.percent}/>}</Stack></Paper>;
}
