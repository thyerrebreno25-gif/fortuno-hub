import {prisma} from "@/lib/prisma";
import {aiFingerprint} from "@/modules/ai/artifacts";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {createAuditBatch} from "./batch-store";
import {auditBatchClients} from "./batch-access";
import type {PilotReading} from "./pilot-reading";
import type {Prisma} from "@/generated/prisma/client";
export const AUDIT_ANALYSIS_VERSION=10;
export const preparedBaseKey=(clientId:string,start:string,end:string,months:number)=>aiFingerprint({v:AUDIT_ANALYSIS_VERSION,clientId,start,end,months});
export function freshPreparedReading(reading:PilotReading|undefined,now=Date.now()){
 const age=reading?now-Date.parse(reading.readAt):Infinity;
 return Boolean(reading?.verified&&Number.isFinite(age)&&age>=0&&age<=5*60000);
}
export async function getPreparedReading(organizationId:string,clientId:string,start:string,end:string,months:number,sourceIdentity?:string){
 const key=preparedBaseKey(clientId,start,end,months);
 const [row]=await prisma.$queryRaw<Array<{result:PilotReading}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${organizationId} AND kind='AUDIT_PREPARED_BASE' AND fingerprint=${key} AND status='READY' AND "expiresAt">NOW()`;
 return freshPreparedReading(row?.result)&&(!sourceIdentity||row.result.sourceIdentity===sourceIdentity)?row.result:null;
}
export async function savePreparedReading(tx:Prisma.TransactionClient,organizationId:string,reading:PilotReading,months:number){
 const key=preparedBaseKey(reading.clientId,reading.start,reading.end,months);
 await tx.$executeRaw`INSERT INTO "HubAIArtifact" ("organizationId",kind,fingerprint,status,result,"leaseUntil","expiresAt") VALUES (${organizationId},'AUDIT_PREPARED_BASE',${key},'READY',${JSON.stringify(reading)}::jsonb,NULL,NOW()+INTERVAL '30 days') ON CONFLICT ("organizationId",kind,fingerprint) DO UPDATE SET status='READY',result=EXCLUDED.result,"leaseUntil"=NULL,"expiresAt"=EXCLUDED."expiresAt","updatedAt"=NOW()`;
}
/** Daily read-only collection for every connected client; WARM never invokes AI. */
export async function scheduleAuditPreparation(now=new Date()){
 const local=new Date(now.toLocaleString("en-US",{timeZone:"America/Sao_Paulo"}));
 if(local.getHours()<6||local.getHours()>=20)return;
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 const managers=await prisma.organizationMember.findMany({where:{role:"MASTER",active:true},select:{id:true,organizationId:true,userId:true,role:true,isTeamLeader:true},orderBy:{createdAt:"asc"}});
 const organizations=new Set<string>();
 for(const member of managers){
  if(organizations.has(member.organizationId))continue;organizations.add(member.organizationId);
  const permissions=await getRolePermissions(member.organizationId,member.role);if(!permissions.AUDIT.canView||!permissions.AUDIT.canCreate||!permissions.AUDIT.canEdit)continue;
  const [paused]=await prisma.$queryRaw<Array<{generation:number}>>`SELECT generation FROM "AuditResetState" WHERE "organizationId"=${member.organizationId} AND "preparingUntil">NOW()`;if(paused)continue;
  const [existing]=await prisma.$queryRaw<Array<{id:string}>>`SELECT id FROM "AuditBatch" WHERE "organizationId"=${member.organizationId} AND mode='WARM' AND ("requestKey"=${"daily-ca-"+day} OR status IN ('QUEUED','RUNNING')) LIMIT 1`;if(existing)continue;
  const clients=(await auditBatchClients(member)).filter(c=>c.contaAzulConnection?.active&&c.contaAzulConnection.status==="CONNECTED");if(!clients.length)continue;
  const start=new Date(Date.UTC(local.getFullYear(),local.getMonth()-1,1,12)).toISOString().slice(0,10);
  await createAuditBatch(member,{periodStart:start,periodEnd:day,historyMonths:6,requestKey:"daily-ca-"+day},{mode:"WARM"});
 }
}
