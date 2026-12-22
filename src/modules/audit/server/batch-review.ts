import {z} from "zod";
import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {isAuditAdministrator} from "../auth";
import {auditDate} from "../period";
import {getAccessibleBatch} from "./batch-access";
import {lockAuditOrganization} from "./epoch";
import {lockAudit} from "./workflow";
import {requireExactStatement} from "../statement-policy";
import type {PilotReading} from "./pilot-reading";
import {batchReviewBlocker,type BatchMember,type BatchItemRow,type BatchRow,type BatchDecision} from "../batch-model";
const input=z.object({itemId:z.string(),revision:z.number().int().positive(),reviewed:z.boolean(),note:z.string().max(3000).default(""),decisions:z.array(z.object({findingId:z.string(),action:z.enum(["SEND","DISMISS","HOLD"]),operatorId:z.string().nullable(),note:z.string().max(3000),dueAt:z.string().nullable()})).max(100)});
async function allowedOperators(member:BatchMember){return prisma.organizationMember.findMany({where:{organizationId:member.organizationId,role:"OPERATOR",isTeamLeader:false,...(!isAuditAdministrator(member.role)&&member.isTeamLeader?{teamLeaderId:member.id}:{})},select:{userId:true}});}
export async function saveAuditBatchReview(member:BatchMember,batchId:string,value:unknown){
 await getAccessibleBatch(member,batchId);const body=input.parse(value),operators=await allowedOperators(member),operatorIds=new Set(operators.map(o=>o.userId));
 return prisma.$transaction(async tx=>{
  await lockAuditOrganization(tx,member.organizationId);
  const [batch]=await tx.$queryRaw<BatchRow[]>`SELECT * FROM "AuditBatch" WHERE id=${batchId} AND "organizationId"=${member.organizationId} FOR UPDATE`;
  if(!batch||(batch.mode&&batch.mode!=="PORTFOLIO")||!["READY_REVIEW","PARTIAL"].includes(batch.status))throw Object.assign(Error("O lote ainda não está disponível para revisão ou já foi enviado."),{status:409});
  const [item]=await tx.$queryRaw<BatchItemRow[]>`SELECT * FROM "AuditBatchItem" WHERE id=${body.itemId} AND "batchId"=${batchId} FOR UPDATE`;
  if(!item||item.status!=="READY_REVIEW"||item.revision!==body.revision||!item.auditId)throw Object.assign(Error("O cliente foi atualizado. Reabra o parecer antes de salvar."),{status:409});
  try{requireExactStatement(item.reading as PilotReading|null);}catch(error){throw Object.assign(error as Error,{status:409});}
  await lockAudit(tx,item.auditId,member.organizationId);
  const findings=await tx.auditFinding.findMany({where:{auditId:item.auditId},select:{id:true,status:true,updatedAt:true}}),ids=new Set(findings.map(f=>f.id));
  if(new Set(body.decisions.map(d=>d.findingId)).size!==body.decisions.length||body.decisions.some(d=>!ids.has(d.findingId)))throw Object.assign(Error("Apontamentos inválidos ou repetidos nesta revisão."),{status:400});
  const changed:BatchDecision[]=body.decisions.map(d=>{
   const finding=findings.find(f=>f.id===d.findingId)!;if(finding.status!=="IDENTIFIED")throw Object.assign(Error("Um apontamento já recebeu uma ação fora do lote. Atualize a revisão."),{status:409});
   if(d.action!=="HOLD"&&!d.note.trim())throw Object.assign(Error("Orientação ou justificativa é obrigatória."),{status:400});
   if(d.action==="SEND"&&(!d.operatorId||!operatorIds.has(d.operatorId)||!auditDate(d.dueAt)))throw Object.assign(Error("Selecione operador autorizado e prazo válido para cada encaminhamento."),{status:400});
   return {...d,note:d.note.trim(),findingUpdatedAt:finding.updatedAt.toISOString()};
  });
  const merged=new Map(item.decisions.filter(d=>ids.has(d.findingId)).map(d=>[d.findingId,d]));for(const decision of changed)merged.set(decision.findingId,decision);
  const decisions=[...merged.values()];
  if(body.reviewed&&(decisions.length!==ids.size||decisions.some(d=>d.action==="HOLD")))throw Object.assign(Error("Decida todos os apontamentos, em todas as páginas, antes de concluir a revisão."),{status:400});
  if(body.reviewed&&decisions.some(d=>findings.find(f=>f.id===d.findingId)?.updatedAt.toISOString()!==d.findingUpdatedAt))throw Object.assign(Error("Um apontamento mudou após o rascunho. Reabra-o e salve a decisão atualizada."),{status:409});
  await tx.$executeRaw`UPDATE "AuditBatchItem" SET decisions=${JSON.stringify(decisions)}::jsonb,"reviewedById"=${body.reviewed?member.userId:null},"reviewedAt"=${body.reviewed?new Date():null},"reviewNote"=${body.note},revision=revision+1,"updatedAt"=NOW() WHERE id=${item.id} AND "batchId"=${batchId}`;
  return {saved:true};
 });
}
export async function sendAuditBatch(member:BatchMember,batchId:string){
 const visible=await getAccessibleBatch(member,batchId);if(visible.testMode)throw Object.assign(Error("Lotes de teste não enviam pendências aos operadores."),{status:409});
 const operators=await allowedOperators(member),operatorIds=new Set(operators.map(o=>o.userId));
 return prisma.$transaction(async tx=>{
  await lockAuditOrganization(tx,member.organizationId);
  const [batch]=await tx.$queryRaw<BatchRow[]>`SELECT * FROM "AuditBatch" WHERE id=${batchId} AND "organizationId"=${member.organizationId} FOR UPDATE`;
  if(!batch||batch.mode&&batch.mode!=="PORTFOLIO")throw Object.assign(Error("Lote indisponível para envio."),{status:404});if(batch.status==="SENT")return {sent:true,reused:true};
  if(batch.status!=="READY_REVIEW"||batch.leaseId)throw Object.assign(Error("Conclua as análises e a revisão antes de enviar."),{status:409});
  const items=await tx.$queryRaw<BatchItemRow[]>`SELECT * FROM "AuditBatchItem" WHERE "batchId"=${batchId} FOR UPDATE`;
  for(const item of items){try{requireExactStatement(item.reading as PilotReading|null);}catch(error){throw Object.assign(error as Error,{status:409});}}
  const audited=[];for(const item of items){if(!item.auditId)throw Error("Cliente sem auditoria completa.");await lockAudit(tx,item.auditId,member.organizationId);const findings=await tx.auditFinding.findMany({where:{auditId:item.auditId},select:{id:true,status:true,updatedAt:true}});audited.push({...item,findingIds:findings.map(f=>f.id),findings});}
  const blocker=batchReviewBlocker(audited);if(blocker)throw Object.assign(Error(blocker),{status:409});
  let sent=0,dismissed=0;const changes:Array<{id:string;operatorId:string|null;note:string;dueAt:string|null;status:string;interactionId:string;action:string;metadata:unknown}>=[];
  for(const item of audited){for(const decision of item.decisions){const finding=item.findings.find(f=>f.id===decision.findingId)!;if(finding.status!=="IDENTIFIED"||decision.findingUpdatedAt!==finding.updatedAt.toISOString())throw Object.assign(Error("Um apontamento foi alterado após a revisão. Revise novamente antes de enviar."),{status:409});if(decision.action==="SEND"&&(!decision.operatorId||!operatorIds.has(decision.operatorId)||!auditDate(decision.dueAt)))throw Error("Operador ou prazo não está mais disponível.");
    changes.push({id:decision.findingId,operatorId:decision.action==="SEND"?decision.operatorId:null,note:decision.note,dueAt:decision.action==="SEND"?decision.dueAt+"T23:59:59-03:00":null,status:decision.action==="SEND"?"SENT":"DISMISSED",interactionId:randomUUID(),action:decision.action==="SEND"?"ASSIGN":"DISMISS",metadata:{batchId,reviewedById:item.reviewedById,reviewedAt:item.reviewedAt?.toISOString()}});
    if(decision.action==="SEND")sent++;else dismissed++;
   }
   await tx.audit.update({where:{id:item.auditId!},data:{status:item.decisions.some(d=>d.action==="SEND")?"SENT_TO_CORRECTION":"IN_REVIEW"}});
   await tx.$executeRaw`UPDATE "AuditBatchItem" SET status='SENT',"updatedAt"=NOW(),revision=revision+1 WHERE id=${item.id}`;
  }
  // One transaction and bounded round trips even for portfolios with many findings.
  if(changes.length){
   const payload=JSON.stringify(changes);
   await tx.$executeRaw`UPDATE "AuditFinding" f SET status=x.status::"AuditFindingStatus","operatorId"=x."operatorId","supervisorNote"=x.note,"dueAt"=x."dueAt"::timestamptz,"sentAt"=CASE WHEN x.status='SENT' THEN NOW() ELSE f."sentAt" END,"updatedAt"=NOW() FROM jsonb_to_recordset(${payload}::jsonb) AS x(id text,status text,"operatorId" text,note text,"dueAt" text) WHERE f.id=x.id AND EXISTS (SELECT 1 FROM "Audit" a WHERE a.id=f."auditId" AND a."organizationId"=${member.organizationId})`;
   await tx.$executeRaw`INSERT INTO "AuditInteraction" (id,"findingId","userId",action,note,metadata,"createdAt") SELECT x."interactionId",x.id,${member.userId},x.action,x.note,x.metadata,NOW() FROM jsonb_to_recordset(${payload}::jsonb) AS x(id text,"interactionId" text,action text,note text,metadata jsonb)`;
  }
  await tx.$executeRaw`UPDATE "AuditBatch" SET status='SENT',"sentAt"=NOW(),"updatedAt"=NOW() WHERE id=${batchId} AND "organizationId"=${member.organizationId}`;
  return {sent:true,assignments:sent,dismissed};
 },{timeout:30000});
}
export async function retryAuditBatch(member:BatchMember,id:string){
 await getAccessibleBatch(member,id);
 return prisma.$transaction(async tx=>{
  await lockAuditOrganization(tx,member.organizationId);
  const [batch]=await tx.$queryRaw<BatchRow[]>`SELECT * FROM "AuditBatch" WHERE id=${id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
  if(!batch||["SENT","CANCELLED"].includes(batch.status))throw Object.assign(Error("O lote não pode ser retomado neste momento."),{status:409});
  // Preserve the previous audit as history; unsupported title snapshots restart as a fresh movement reading.
  await tx.$executeRaw`UPDATE "AuditBatchItem" SET phase='READ',"auditId"=NULL,reading=NULL,reviews='[]',decisions='[]',"reviewedAt"=NULL,"reviewedById"=NULL,"segmentsDone"=0,"segmentCount"=0 WHERE "batchId"=${id} AND status IN ('FAILED','BUDGET_WAIT') AND phase='AI' AND (COALESCE(reading->>'basis','vencimento')<>'movimentacao' OR reading->'documentEntries' IS NULL)`;
  await tx.$executeRaw`UPDATE "AuditBatchItem" SET status=CASE WHEN phase='READ' THEN 'QUEUED' ELSE 'ANALYZING' END,"lastError"=NULL,"nextAttemptAt"=NULL,"updatedAt"=NOW(),revision=revision+1 WHERE "batchId"=${id} AND status IN ('FAILED','BUDGET_WAIT')`;
  const active=batch.status==="RUNNING"&&batch.leaseId&&batch.leaseUntil&&new Date(batch.leaseUntil).getTime()>Date.now();
  if(active)await tx.$executeRaw`UPDATE "AuditBatch" SET "lastError"=NULL,"updatedAt"=NOW() WHERE id=${id}`;
  else await tx.$executeRaw`UPDATE "AuditBatch" SET status='QUEUED',"leaseId"=NULL,"leaseUntil"=NULL,"lastError"=NULL,"updatedAt"=NOW() WHERE id=${id}`;
  return {resumed:true};
 });
}
