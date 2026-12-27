import type {AuditReadProgress} from "./batch-progress";
import type {PilotReading} from "./server/pilot-reading";
import type {PilotAIReview,PilotSourceRow} from "./pilot-model";
export type AuditBatchState="QUEUED"|"RUNNING"|"PAUSED_BUDGET"|"READY_REVIEW"|"PARTIAL"|"SENT"|"CANCELLED";
export type AuditBatchItemState="QUEUED"|"READING"|"ANALYZING"|"READY_REVIEW"|"FAILED"|"BUDGET_WAIT"|"SENT";
export type BatchDecision={findingId:string;action:"SEND"|"DISMISS"|"HOLD";operatorId:string|null;note:string;dueAt:string|null;findingUpdatedAt?:string};
export type BatchMember={id:string;userId:string;organizationId:string;role:string;isTeamLeader:boolean;teamMembers?:Array<{userId:string}>};
export type BatchRow={requestKey?:string;mode?:"PORTFOLIO"|"SINGLE"|"WARM";id:string;organizationId:string;createdById:string;reviewerId:string;team:string|null;ownerId:string|null;periodStart:string;periodEnd:string;historyMonths:number;testMode:boolean;status:AuditBatchState;leaseId:string|null;leaseUntil:Date|null;createdAt:Date;updatedAt:Date;lastError:string|null;sentAt:Date|null};
export type BatchItemRow={progress?:AuditReadProgress;updatedAt?:Date;programming?:unknown;id:string;batchId:string;clientId:string;auditId:string|null;status:AuditBatchItemState;phase:"READ"|"AI";attempts:number;nextAttemptAt:Date|null;lastError:string|null;reading:PilotReading|null;reviews:PilotAIReview[];decisions:BatchDecision[];reviewedAt:Date|null;reviewedById:string|null;reviewNote:string|null;revision:number;recordCount:number;segmentCount:number;segmentsDone:number};
export function batchState(items:Array<{status:string}>,cancelled=false):AuditBatchState{
 if(cancelled)return "CANCELLED";
 if(items.some(i=>i.status==="BUDGET_WAIT"))return "PAUSED_BUDGET";
 if(items.some(i=>["QUEUED","READING","ANALYZING"].includes(i.status)))return "RUNNING";
 if(items.some(i=>i.status==="FAILED"))return "PARTIAL";
 if(items.length&&items.every(i=>i.status==="SENT"))return "SENT";
 return "READY_REVIEW";
}
/** No sampling: every row belongs to exactly one bounded model request. */
export function auditReadingSegments(rows:PilotSourceRow[],maxRows=100,maxBytes=60000){
 const segments:PilotSourceRow[][]=[];let current:PilotSourceRow[]=[],bytes=0;
 for(const row of rows){const size=new TextEncoder().encode(JSON.stringify(row)).length;if(size>maxBytes)throw Error("Um título excedeu o limite de leitura da IA. Confira a origem, sem omitir esse registro.");if(current.length&&(current.length>=maxRows||bytes+size>maxBytes)){segments.push(current);current=[];bytes=0;}current.push(row);bytes+=size;}
 if(current.length||!rows.length)segments.push(current);return segments;
}
export function batchReviewBlocker(items:Array<{status:string;reviewedAt:unknown;decisions:BatchDecision[];findingIds:string[]}>){
 if(!items.length)return "Este lote não possui clientes.";
 for(const item of items){if(item.status!=="READY_REVIEW")return "Todos os clientes precisam concluir a análise antes do envio. Corrija as falhas pendentes.";if(!item.reviewedAt)return "Revise o parecer de cada cliente antes do envio.";const ids=new Set(item.findingIds),seen=new Set(item.decisions.map(d=>d.findingId));if(ids.size!==seen.size||item.decisions.some(d=>!ids.has(d.findingId))||seen.size!==item.decisions.length)return "Todos os apontamentos precisam de uma decisão do gestor.";if(item.decisions.some(d=>d.action==="HOLD"))return "Existem apontamentos mantidos em revisão.";if(item.decisions.some(d=>!d.note.trim()||d.action==="SEND"&&(!d.operatorId||!d.dueAt)))return "Defina orientação, operador e prazo para cada encaminhamento; descartes exigem justificativa.";}
 return null;
}
export function budgetFailure(message:string){return /limite di[aá]rio|teto di[aá]rio|margem de tokens|uso pago|insufficient_quota|saldo de cr[eé]ditos|cota|quota|billing|cr[eé]ditos/i.test(message);}
