import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {lockAuditOrganization} from "./epoch";
import {aiFingerprint} from "@/modules/ai/artifacts";
import type {BatchMember} from "../batch-model";
async function permission(member:BatchMember|null){
 if(!member)throw Object.assign(Error("Sessão inválida."),{status:401});if(member.role!=="MASTER")throw Object.assign(Error("Somente o Master pode zerar as auditorias."),{status:403});
 const permissions=await getRolePermissions(member.organizationId,member.role);if(!permissions.AUDIT.canView||!permissions.AUDIT.canDelete)throw Object.assign(Error("Seu perfil não permite excluir auditorias."),{status:403});return member;
}
async function snapshot(tx:Prisma.TransactionClient,organizationId:string){
 await tx.$queryRaw`SELECT id FROM "Audit" WHERE "organizationId"=${organizationId} ORDER BY id FOR UPDATE`;
 await tx.$queryRaw`SELECT id FROM "AuditBatch" WHERE "organizationId"=${organizationId} ORDER BY id FOR UPDATE`;
 const audits=await tx.audit.findMany({where:{organizationId},orderBy:{id:"asc"},include:{files:{orderBy:{id:"asc"}},findings:{orderBy:{id:"asc"},include:{interactions:{orderBy:{id:"asc"}}}},checklist:{orderBy:{id:"asc"}}}});
 const batches=await tx.$queryRaw<Array<Record<string,unknown>>>`SELECT * FROM "AuditBatch" WHERE "organizationId"=${organizationId} ORDER BY id`;
 const items=await tx.$queryRaw<Array<Record<string,unknown>>>`SELECT i.* FROM "AuditBatchItem" i JOIN "AuditBatch" b ON b.id=i."batchId" WHERE b."organizationId"=${organizationId} ORDER BY i.id`;
 return {audits,batches,items};
}
export async function auditResetCounts(value:BatchMember|null){const member=await permission(value);const [counts]=await prisma.$queryRaw<Array<{audits:number;findings:number;batches:number;items:number}>>`SELECT (SELECT COUNT(*)::int FROM "Audit" WHERE "organizationId"=${member.organizationId}) AS audits,(SELECT COUNT(*)::int FROM "AuditFinding" f JOIN "Audit" a ON a.id=f."auditId" WHERE a."organizationId"=${member.organizationId}) AS findings,(SELECT COUNT(*)::int FROM "AuditBatch" WHERE "organizationId"=${member.organizationId}) AS batches,(SELECT COUNT(*)::int FROM "AuditBatchItem" i JOIN "AuditBatch" b ON b.id=i."batchId" WHERE b."organizationId"=${member.organizationId}) AS items`;return counts;}
export async function prepareAuditReset(value:BatchMember|null){
 const member=await permission(value);
 return prisma.$transaction(async tx=>{
  await lockAuditOrganization(tx,member.organizationId);
  await tx.$executeRaw`INSERT INTO "AuditResetState" ("organizationId",generation,"preparingUntil") VALUES (${member.organizationId},0,NOW()+INTERVAL '30 minutes') ON CONFLICT ("organizationId") DO UPDATE SET "preparingUntil"=EXCLUDED."preparingUntil"`;
  const data=await snapshot(tx,member.organizationId);
  await tx.$executeRaw`UPDATE "AuditBatch" SET status='CANCELLED',"leaseId"=NULL,"leaseUntil"=NULL,"updatedAt"=NOW() WHERE "organizationId"=${member.organizationId} AND status<>'CANCELLED'`;
  const key=aiFingerprint({organizationId:member.organizationId,id:randomUUID()}),fingerprint=aiFingerprint(await snapshot(tx,member.organizationId)),createdAt=new Date().toISOString(),expiresAt=new Date(Date.now()+30*86400000);
  const counts={audits:data.audits.length,findings:data.audits.reduce((s,a)=>s+a.findings.length,0),batches:data.batches.length,items:data.items.length};
  const backup={version:1,organizationId:member.organizationId,preparedById:member.userId,createdAt,fingerprint,counts,data};
  await tx.$executeRaw`INSERT INTO "HubAIArtifact" ("organizationId",kind,fingerprint,status,result,"leaseUntil","expiresAt") VALUES (${member.organizationId},'AUDIT_RESET_BACKUP',${key},'READY',${JSON.stringify(backup)}::jsonb,NULL,${expiresAt})`;
  return {backupId:key,counts,createdAt,expiresAt:expiresAt.toISOString(),paused:true};
 },{timeout:60000});
}
export async function executeAuditReset(value:BatchMember|null,body:Record<string,unknown>){
 const member=await permission(value);if(body.confirmation!=="ZERAR AUDITORIAS"||typeof body.backupId!=="string"||!/^[a-f0-9]{64}$/.test(body.backupId))throw Object.assign(Error("Prepare a cópia e confirme ZERAR AUDITORIAS para continuar."),{status:400});
 return prisma.$transaction(async tx=>{
  await lockAuditOrganization(tx,member.organizationId);
  const [row]=await tx.$queryRaw<Array<{result:{organizationId:string;preparedById:string;fingerprint:string;counts:{audits:number;findings:number;batches:number;items:number}}}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind='AUDIT_RESET_BACKUP' AND fingerprint=${body.backupId as string} AND status='READY' AND "expiresAt">NOW() FOR UPDATE`;
  if(!row||row.result.preparedById!==member.userId||row.result.organizationId!==member.organizationId)throw Object.assign(Error("Cópia de recuperação não encontrada para este acesso."),{status:409});
  const current=await snapshot(tx,member.organizationId);if(aiFingerprint(current)!==row.result.fingerprint)throw Object.assign(Error("As auditorias mudaram após a cópia. Prepare uma nova cópia antes de zerar."),{status:409});
  await tx.$executeRaw`INSERT INTO "AuditResetState" ("organizationId",generation,"resetAt","resetById") VALUES (${member.organizationId},1,NOW(),${member.userId}) ON CONFLICT ("organizationId") DO UPDATE SET generation="AuditResetState".generation+1,"resetAt"=NOW(),"resetById"=EXCLUDED."resetById","preparingUntil"=NULL`;
  await tx.audit.deleteMany({where:{organizationId:member.organizationId}});
  await tx.$executeRaw`DELETE FROM "AuditBatch" WHERE "organizationId"=${member.organizationId}`;
  await tx.$executeRaw`DELETE FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind IN ('AUDIT_PILOT_READING','AUDIT_PILOT_ANALYSIS','AUDIT_BATCH_SEGMENT','AUDIT_BATCH_DATASET','AUDIT_PREPARED_BASE')`;
  await tx.auditLog.create({data:{userId:member.userId,action:"AUDIT_RESET_ALL",entity:"Audit",afterData:{backupId:body.backupId as string,counts:row.result.counts}}});
  return {reset:true,removed:row.result.counts,backupId:body.backupId,remaining:{audits:0,findings:0,batches:0,items:0}};
 },{timeout:60000});
}
export async function getAuditResetBackup(value:BatchMember|null,id:string){
 const member=await permission(value);if(!/^[a-f0-9]{64}$/.test(id))throw Object.assign(Error("Cópia inválida."),{status:400});
 const [row]=await prisma.$queryRaw<Array<{result:unknown}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind='AUDIT_RESET_BACKUP' AND fingerprint=${id} AND status='READY' AND "expiresAt">NOW()`;if(!row)throw Object.assign(Error("Cópia não encontrada."),{status:404});return row.result;
}
