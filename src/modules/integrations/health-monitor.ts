import "server-only";
import {createHash,randomUUID} from "node:crypto";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {collectIntegrationHealth,monitorId} from "./health-server";
import type {IntegrationHealth} from "./health-model";
import {readReportSpace,reportChatAccessToken} from "@/modules/management/operator-report-google";
import {decryptIntegrationSecret} from "@/modules/purchase-invoices/server/crypto";
import {instanceState,uazapiRequest} from "@/modules/whatsapp/uazapi";

const digest=(value:string)=>createHash("sha256").update(value).digest("hex").slice(0,24);
export const incidentPrefix=(org:string)=>"integration-health:"+digest(org)+":";
export function alertRecipients<T extends {role:string}>(members:T[]):T[]{const masters=members.filter(m=>m.role==="MASTER");return masters.length?masters:members.filter(m=>m.role==="ADMIN");}
export async function probeCriticalConnections(organizationId:string){
 // Read-only provider requests. No message, report or attachment is sent.
 await Promise.allSettled([
  (async()=>{
   const c=await prisma.whatsAppConnection.findUnique({where:{organizationId}});
   if(!c||c.status==="PAUSED")return;
   try{
    const state=instanceState(await uazapiRequest(c.serverUrl,decryptIntegrationSecret(c.tokenEncrypted),"/instance/status",undefined,{timeoutMs:8000}));
    if(state.instanceId&&state.instanceId!==c.instanceId)throw new Error("INSTANCE_CHANGED");
    await prisma.whatsAppConnection.updateMany({where:{id:c.id,tokenHash:c.tokenHash},data:{status:state.status,lastCheckedAt:new Date(),lastError:null}});
   }catch{await prisma.whatsAppConnection.updateMany({where:{id:c.id,tokenHash:c.tokenHash},data:{status:"UNAVAILABLE",lastCheckedAt:new Date(),lastError:"Não foi possível confirmar a conexão da instância."}});}
  })(),
  (async()=>{
   const [c]=await prisma.$queryRaw<Array<{configuredById:string;spaceName:string}>>(Prisma.sql`SELECT "configuredById","spaceName" FROM "OperatorReportConfig" WHERE "organizationId"=${organizationId} AND enabled=true AND "spaceName" IS NOT NULL`);
   if(!c)return;
   const id="integration-report-probe:"+organizationId;
   let lastError:string|null=null;
   try{const token=await reportChatAccessToken(organizationId,c.configuredById);await readReportSpace(token,c.spaceName);}catch{lastError="Não foi possível confirmar o acesso ao destino do relatório.";}
   await prisma.managementSyncState.upsert({where:{id},create:{id,origin:"integration-probe",lastFinishedAt:new Date(),lastError},update:{lastFinishedAt:new Date(),lastError}});
  })(),
  (async()=>{
   const configs=await prisma.$queryRaw<Array<{team:string;configuredById:string;spaceName:string}>>(Prisma.sql`SELECT team,"configuredById","spaceName" FROM "OperatorTeamReportConfig" WHERE "organizationId"=${organizationId} AND enabled=true`);
   await Promise.all(configs.map(async c=>{
    const id="integration-team-report-probe:"+organizationId+":"+c.team;
    let lastError:string|null=null;
    try{const token=await reportChatAccessToken(organizationId,c.configuredById);await readReportSpace(token,c.spaceName);}catch{lastError="Não foi possível confirmar o acesso ao grupo do time.";}
    await prisma.managementSyncState.upsert({where:{id},create:{id,origin:"integration-probe",lastFinishedAt:new Date(),lastError},update:{lastFinishedAt:new Date(),lastError}});
   }));
  })()
 ]);
}

export async function reconcileHealthIncidents(organizationId:string,items:IntegrationHealth[],now=new Date()){
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"integration-incidents:"+organizationId}))`;
  const members=await tx.organizationMember.findMany({where:{organizationId,active:true,role:{in:["MASTER","ADMIN"]}},select:{id:true,role:true}});
  const recipients=alertRecipients(members);
  if(!recipients.length)return {created:0,closed:0};
  const prefix=incidentPrefix(organizationId);
  const open=await tx.notice.findMany({where:{organizationId,id:{startsWith:prefix},closedAt:null},select:{id:true,body:true}});
  const known=new Map(items.map(item=>[digest(item.id),item]));
  const unknownFamilies=new Set(items.filter(item=>item.status==="UNKNOWN").map(item=>item.id.split(":")[0]));
  let created=0,closed=0;
  for(const item of items){
   if(item.status!=="ERROR")continue;
   const key=digest(item.id),existing=open.find(n=>n.id.split(":")[3]===key);
   const body=[item.account?"Conta / cliente: "+item.account:null,"Processo: "+item.processes,"Serviço: "+item.provider,item.detail,"Ação: "+item.action,"Acompanhe em Configurações → Conexões."].filter(Boolean).join("\n");
   if(existing){
    if(existing.body!==body)await tx.notice.update({where:{id:existing.id},data:{body}});
    await tx.noticeRecipient.createMany({data:recipients.map(m=>({noticeId:existing.id,memberId:m.id})),skipDuplicates:true});
    // Remove access for recipients who became inactive or lost the owner role.
    await tx.noticeRecipient.deleteMany({where:{noticeId:existing.id,memberId:{notIn:recipients.map(m=>m.id)}}});
    continue;
   }
   const id=prefix+item.id.split(":")[0]+":"+key+":"+randomUUID();
   await tx.notice.create({data:{id,organizationId,authorMemberId:recipients[0].id,scope:"MEMBERS",kind:"ALERT",priority:item.critical?"CRITICAL":"HIGH",title:"Falha de conexão · "+item.name,body,createdAt:now,recipients:{create:recipients.map(m=>({memberId:m.id}))}}});
   created++;
  }
  for(const incident of open){
   const family=incident.id.split(":")[2],item=known.get(incident.id.split(":")[3]);
   // A missing/failed status query is never evidence of recovery.
   if(unknownFamilies.has(family)||item?.status==="ERROR"||item?.status==="UNKNOWN")continue;
   await tx.notice.update({where:{id:incident.id},data:{closedAt:now}});
   await tx.noticeRecipient.updateMany({where:{noticeId:incident.id},data:{completedAt:now}});
   closed++;
  }
  return {created,closed};
 },{timeout:15000});
}

export async function runIntegrationMonitor(organizationId:string,now=new Date(),manual=false){
 const id=monitorId(organizationId),leaseUntil=new Date(+now+2*60000),nextEligible=new Date(+now- (manual?60000:5*60000));
 const claimed=await prisma.$queryRaw<Array<{id:string}>>(Prisma.sql`
  INSERT INTO "ManagementSyncState" (id,origin,"lastStartedAt","leaseUntil") VALUES (${id},'integration-monitor',${now},${leaseUntil})
  ON CONFLICT (id) DO UPDATE SET "lastStartedAt"=EXCLUDED."lastStartedAt","leaseUntil"=EXCLUDED."leaseUntil"
  WHERE ("ManagementSyncState"."leaseUntil" IS NULL OR "ManagementSyncState"."leaseUntil"<=${now})
    AND ("ManagementSyncState"."lastStartedAt" IS NULL OR "ManagementSyncState"."lastStartedAt"<=${nextEligible})
  RETURNING id`);
 if(!claimed.length)return {skipped:true};
 try{
  await probeCriticalConnections(organizationId);
  const health=await collectIntegrationHealth(organizationId,now);
  const result=await reconcileHealthIncidents(organizationId,health.items,now);
  await prisma.managementSyncState.updateMany({where:{id,lastStartedAt:now},data:{lastFinishedAt:new Date(),leaseUntil:null,lastError:health.items.some(item=>item.status==="UNKNOWN"&&item.id!=="worker")?"Algumas conexões não puderam ser confirmadas.":null}});
  return {skipped:false,...result};
 }catch{
  await prisma.managementSyncState.updateMany({where:{id,lastStartedAt:now},data:{lastFinishedAt:new Date(),leaseUntil:null,lastError:"Não foi possível concluir a verificação das conexões."}});
  throw new Error("INTEGRATION_MONITOR_FAILED");
 }
}
export async function processIntegrationMonitoring(){
 const organizations=await prisma.organizationMember.findMany({where:{active:true,role:{in:["MASTER","ADMIN"]}},distinct:["organizationId"],select:{organizationId:true}});
 const results=await Promise.allSettled(organizations.map(m=>runIntegrationMonitor(m.organizationId)));
 return {checked:results.length,failed:results.filter(r=>r.status==="rejected").length};
}
export async function integrationNotifications(organizationId:string,userId:string){
 const member=await prisma.organizationMember.findFirst({where:{organizationId,userId,active:true,role:{in:["MASTER","ADMIN"]}},select:{id:true}});
 if(!member)return [];
 const rows=await prisma.notice.findMany({where:{organizationId,id:{startsWith:incidentPrefix(organizationId)},closedAt:null,recipients:{some:{memberId:member.id}}},orderBy:{createdAt:"desc"},take:30,select:{id:true,title:true,body:true,createdAt:true,priority:true}});
 return rows.map(n=>({id:n.id,type:"ERROR" as const,title:n.title,description:n.body||"Confira o painel de conexões.",href:"/configuracoes?tab=connections",createdAt:n.createdAt.toISOString(),popup:true,priority:n.priority==="CRITICAL"?100:80}));
}
