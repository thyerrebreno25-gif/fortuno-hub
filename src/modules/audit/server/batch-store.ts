import {auditAssigneeWhere} from "./assignees";
import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {Prisma} from "@/generated/prisma/client";
import {canSuperviseAudit,isAuditAdministrator} from "../auth";
import {auditDate} from "../period";
import {auditBatchClients,getAccessibleBatch} from "./batch-access";
import {auditGeneration,guardAuditGeneration} from "./epoch";
import type {BatchMember,BatchRow,BatchItemRow} from "../batch-model";
import {auditProgrammingForClients} from "./programming";
export const batchItemColumns=Prisma.raw('i.progress,i."updatedAt",i.id,i."batchId",i."clientId",i."auditId",i.status,i.phase,i.attempts,i."nextAttemptAt",i."lastError",i.decisions,i."reviewedAt",i."reviewedById",i."reviewNote",i.revision,i."recordCount",i."segmentCount",i."segmentsDone"');
export async function createAuditBatch(member:BatchMember,body:Record<string,unknown>,options:{clientId?:string;mode?:"SINGLE"|"WARM";programming?:unknown}={}){
 const generation=await auditGeneration(member.organizationId);
 const start=auditDate(body.periodStart),end=auditDate(body.periodEnd),months=Number(body.historyMonths??6),team=typeof body.team==="string"&&body.team!=="ALL"?body.team:null,ownerId=typeof body.ownerId==="string"&&body.ownerId?body.ownerId:null;
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 if(!start||!end||start>end||end>today||+new Date(end)-+new Date(start)>366*86400000||!Number.isInteger(months)||months<3||months>12)throw Object.assign(Error("Informe período já iniciado de até 12 meses e histórico entre 3 e 12 meses."),{status:400});
 if(typeof body.requestKey!=="string"||!/^[a-zA-Z0-9-]{12,80}$/.test(body.requestKey))throw Object.assign(Error("Atualize a tela antes de iniciar o lote."),{status:400});
 const testMode=body.testMode===true;if(testMode&&member.role!=="MASTER")throw Object.assign(Error("O modo de teste é reservado ao Master."),{status:403});
 const reviewerId=isAuditAdministrator(member.role)&&typeof body.reviewerId==="string"?body.reviewerId:member.userId;
 const reviewer=await prisma.organizationMember.findFirst({where:{organizationId:member.organizationId,userId:reviewerId,active:true},select:{id:true,role:true,isTeamLeader:true,teamMembers:{select:{userId:true}}}});
 if(!reviewer||!canSuperviseAudit(reviewer.role,reviewer.isTeamLeader))throw Object.assign(Error("Selecione um gestor da organização para revisar o lote."),{status:400});
 let clients=await auditBatchClients(member,team,ownerId);
 if(options.clientId)clients=clients.filter(c=>c.id===options.clientId);
 if(options.mode==="WARM"){const paused=await prisma.$queryRaw<Array<{clientId:string}>>`SELECT "clientId" FROM "ContaAzulMcpPolicy" WHERE "organizationId"=${member.organizationId} AND enabled=FALSE`;const disabled=new Set(paused.map(c=>c.clientId));clients=clients.filter(c=>c.contaAzulConnection?.active&&c.contaAzulConnection.status==="CONNECTED"&&!disabled.has(c.id));}
 if(testMode&&Array.isArray(body.testClientIds)){
  const ids=[...new Set(body.testClientIds.filter((id):id is string=>typeof id==="string"))];if(!ids.length||ids.length>5||ids.some(id=>!clients.some(c=>c.id===id)))throw Object.assign(Error("O teste aceita até cinco clientes da carteira escolhida."),{status:400});clients=clients.filter(c=>ids.includes(c.id));
 }
 if(!clients.length)throw Object.assign(Error("A carteira selecionada não possui clientes ativos acessíveis."),{status:400});
 if(!isAuditAdministrator(reviewer.role)){const permitted=new Set((await auditBatchClients({...reviewer,userId:reviewerId,organizationId:member.organizationId})).map(c=>c.id));if(clients.some(c=>!permitted.has(c.id)))throw Object.assign(Error("O gestor escolhido não é responsável por toda essa carteira. Ajuste a equipe ou o gestor revisor."),{status:400});}
 const programmingByClient=!options.mode?await auditProgrammingForClients(member.organizationId,clients.map(client=>client.id),today):new Map();
 return prisma.$transaction(async tx=>{
  await guardAuditGeneration(tx,member.organizationId,generation);
  const [old]=await tx.$queryRaw<BatchRow[]>`SELECT * FROM "AuditBatch" WHERE "organizationId"=${member.organizationId} AND "createdById"=${member.userId} AND "requestKey"=${body.requestKey as string}`;if(old)return old;
  if(options.mode==="WARM"&&options.clientId){const [active]=await tx.$queryRaw<BatchRow[]>`SELECT b.* FROM "AuditBatch" b JOIN "AuditBatchItem" i ON i."batchId"=b.id WHERE b."organizationId"=${member.organizationId} AND b.mode='WARM' AND b.status IN ('QUEUED','RUNNING') AND i."clientId"=${options.clientId} AND i.status IN ('QUEUED','READING') ORDER BY b."createdAt" LIMIT 1`;if(active)return active;}
  const id=randomUUID();const [batch]=await tx.$queryRaw<BatchRow[]>`INSERT INTO "AuditBatch" (id,"organizationId","createdById","reviewerId",team,"ownerId","periodStart","periodEnd","historyMonths","testMode","requestKey",mode) VALUES (${id},${member.organizationId},${member.userId},${reviewerId},${team},${ownerId},${start},${end},${months},${testMode},${body.requestKey as string},${options.mode||"PORTFOLIO"}) RETURNING *`;
  for(const client of clients){const connected=Boolean(client.contaAzulConnection?.active&&client.contaAzulConnection.status==="CONNECTED");await tx.$executeRaw`INSERT INTO "AuditBatchItem" (id,"batchId","clientId",status,"lastError",programming) VALUES (${randomUUID()},${id},${client.id},${connected?"QUEUED":"FAILED"},${connected?null:"Cliente sem conexão ativa com o Conta Azul. Conecte e tente novamente."},${JSON.stringify(options.programming||programmingByClient.get(client.id)||null)}::jsonb)`;}
  return batch;
 },{timeout:20000});
}
export async function listAuditBatches(member:BatchMember){return prisma.$queryRaw<Array<BatchRow&{total:number;ready:number;failed:number;reviewed:number}>>`SELECT b.*,COUNT(i.id)::int AS total,COUNT(i.id) FILTER(WHERE i.status IN ('READY_REVIEW','SENT'))::int AS ready,COUNT(i.id) FILTER(WHERE i.status='FAILED')::int AS failed,COUNT(i.id) FILTER(WHERE i."reviewedAt" IS NOT NULL)::int AS reviewed FROM "AuditBatch" b LEFT JOIN "AuditBatchItem" i ON i."batchId"=b.id WHERE b."organizationId"=${member.organizationId} AND b.mode='PORTFOLIO' AND (${isAuditAdministrator(member.role)} OR b."reviewerId"=${member.userId}) GROUP BY b.id ORDER BY b."createdAt" DESC LIMIT 40`;}
export async function auditBatchDetail(member:BatchMember,id:string,itemId?:string|null,page=1,reviewPage=1){
 page=Math.max(1,Math.min(100000,Math.trunc(page)||1));reviewPage=Math.max(1,Math.min(10000,Math.trunc(reviewPage)||1));
 const batch=await getAccessibleBatch(member,id);
 const items=await prisma.$queryRaw<Array<Omit<BatchItemRow,"reading">&{clientName:string;document:string|null;payableResponsibleId:string|null;receivableResponsibleId:string|null;generalResponsibleId:string|null;findings:number}>>`SELECT ${batchItemColumns},CASE WHEN i.id=${itemId||""} THEN i.reviews ELSE '[]'::jsonb END AS reviews,c.name AS "clientName",c.document,c."payableResponsibleId",c."receivableResponsibleId",c."generalResponsibleId",(SELECT COUNT(*)::int FROM "AuditFinding" f WHERE f."auditId"=i."auditId") AS findings FROM "AuditBatchItem" i JOIN "Client" c ON c.id=i."clientId" WHERE i."batchId"=${id} ORDER BY c.name`;
 const selected=itemId?items.find(i=>i.id===itemId):null;
 let audit=null;if(selected?.auditId)audit=await prisma.audit.findFirst({where:{id:selected.auditId,organizationId:member.organizationId},select:{id:true,status:true,summary:true,client:{select:{name:true}},findings:{orderBy:[{createdAt:"asc"},{id:"asc"}],skip:(page-1)*20,take:20,select:{id:true,title:true,description:true,flow:true,source:true,ruleCode:true,severity:true,status:true,evidence:true,operatorId:true,supervisorNote:true,dueAt:true}}}});
 const operators=await prisma.organizationMember.findMany({where:auditAssigneeWhere(member),select:{userId:true,user:{select:{name:true,email:true}}},orderBy:{user:{name:"asc"}}});
 const findingIds=new Set(audit?.findings.map(f=>f.id)||[]);
 const [blocking]=await prisma.$queryRaw<Array<{mode:string;active:boolean}>>`SELECT mode,("leaseId" IS NOT NULL AND "leaseUntil">NOW()) AS active FROM "AuditBatch" WHERE "organizationId"=${member.organizationId} AND status='RUNNING' AND id<>${id} ORDER BY "updatedAt" LIMIT 1`;
 const queue=blocking?{state:blocking.active?"WAITING":"RECOVERY",message:blocking.active?"Outro processamento da organização está em andamento. Este lote será retomado automaticamente.":"Uma execução anterior foi interrompida. A retomada automática vai recuperar a fila, preservando o progresso."}:null;
 return {batch,queue,items:items.map(i=>({...i,decisionCount:i.decisions.length,decisions:i.id===itemId?i.decisions.filter(d=>findingIds.has(d.findingId)):[],reviewCount:i.reviews.length,reviews:i.id===itemId?i.reviews.slice((reviewPage-1)*5,reviewPage*5):[]})),audit,page,pageSize:20,reviewPage,operators:operators.map(o=>({id:o.userId,name:o.user.name||o.user.email}))};
}
