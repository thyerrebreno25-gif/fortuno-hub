import {clientViewIdentity} from "@/modules/clients/groups";
import "server-only";
import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {Prisma} from "@/generated/prisma/client";
import {canManageOperations,getOperationMember} from "./auth";
import {adHocDay,boundedAdHocEntry,AD_HOC_PROCESS_ID,type AdHocDay,type AdHocSummary} from "./ad-hoc-model";
import {operationClientTeam} from "./teams";
import {analyticsPeriod,entryAllocation,type AnalyticsEntry} from "./analytics";
type Member=NonNullable<Awaited<ReturnType<typeof getOperationMember>>>;
type Db=Pick<Prisma.TransactionClient,"$executeRaw"|"$queryRaw">;
export class AdHocError extends Error{constructor(message:string,public status:number){super(message);}}
export async function closeAdHocTimers(db:Db,org:string,userId:string,now=new Date()){
 return db.$executeRaw`UPDATE "OperationAdHocTime" SET "endedAt"=(day||' 23:00:00')::timestamp,
 seconds=GREATEST(0,FLOOR(EXTRACT(EPOCH FROM ((day||' 23:00:00')::timestamp-"startedAt"))))::int
 WHERE "organizationId"=${org} AND "userId"=${userId} AND "endedAt" IS NULL AND (day||' 23:00:00')::timestamp<=${now}`;
}
/** Called under the same per-user advisory lock as regular operation timers. */
export async function pauseAdHocTimers(db:Db,org:string,userId:string,now=new Date()){
 return db.$executeRaw`UPDATE "OperationAdHocTime" SET "endedAt"=LEAST(${now}::timestamp,(day||' 23:00:00')::timestamp),
 seconds=GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (LEAST(${now}::timestamp,(day||' 23:00:00')::timestamp)-"startedAt"))))::int
 WHERE "organizationId"=${org} AND "userId"=${userId} AND "endedAt" IS NULL`;
}
const portfolio=(userId:string)=>({OR:[{payableResponsibleId:userId},{receivableResponsibleId:userId},{generalResponsibleId:userId},{operationLeaderId:userId},{operationConfigurations:{some:{active:true,responsibleId:userId}}}]});
export async function getAdHocDay(member:Member,now=new Date()):Promise<AdHocDay>{
 const window=adHocDay(now);
 await closeAdHocTimers(prisma,member.organizationId,member.userId,now);
 const [clients,entries]=await Promise.all([
  prisma.client.findMany({where:{organizationId:member.organizationId,active:true,...portfolio(member.userId)},select:{id:true,name:true,notionSquad:true,serviceSquad:true,payableResponsibleId:true,receivableResponsibleId:true,operationLeaderId:true},orderBy:{name:"asc"}}),
  prisma.$queryRaw<Array<{clientId:string;name:string;notionSquad:string|null;serviceSquad:string|null;seconds:number;startedAt:Date|null}>>`
   SELECT e."clientId",c.name,c."notionSquad",c."serviceSquad"::text,
    COALESCE(SUM(e.seconds) FILTER (WHERE e."endedAt" IS NOT NULL),0)::int AS seconds,
    MAX(e."startedAt") FILTER (WHERE e."endedAt" IS NULL) AS "startedAt"
   FROM "OperationAdHocTime" e JOIN "Client" c ON c.id=e."clientId" AND c."organizationId"=e."organizationId"
   WHERE e."organizationId"=${member.organizationId} AND e."userId"=${member.userId} AND e.day=${window.day}
   GROUP BY e."clientId",c.name,c."notionSquad",c."serviceSquad"`
 ]);
 const index=new Map(entries.map(row=>[row.clientId,row]));
 const rows=clients.map(client=>({id:client.id,name:client.name,team:operationClientTeam(client),roles:[...(client.payableResponsibleId===member.userId?["Contas a pagar"]:[]),...(client.receivableResponsibleId===member.userId?["Contas a receber"]:[]),...(client.operationLeaderId===member.userId?["Gestão da carteira"]:[])],seconds:Number(index.get(client.id)?.seconds||0),startedAt:index.get(client.id)?.startedAt?.toISOString()||null,inPortfolio:true}));
 const known=new Set(clients.map(c=>c.id));
 for(const entry of entries)if(!known.has(entry.clientId))rows.push({id:entry.clientId,name:entry.name,team:operationClientTeam(entry as Parameters<typeof operationClientTeam>[0]),roles:["Apontamento registrado hoje"],seconds:Number(entry.seconds),startedAt:entry.startedAt?.toISOString()||null,inPortfolio:false});
 return {...window,serverNow:now.toISOString(),canEdit:member.canEdit!==false,clients:rows};
}
export async function changeAdHocTimer(member:Member,clientId:string,action:"start"|"stop"){
 if(member.canEdit===false)throw new AdHocError("Sem permissão para apontar tempo.",403);
 await prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operation-timer:"+member.userId}))`;
  const now=new Date(),window=adHocDay(now);
  await closeAdHocTimers(tx,member.organizationId,member.userId,now);
  if(action==="stop"){
   await tx.$executeRaw`UPDATE "OperationAdHocTime" SET "endedAt"=${now},seconds=GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (${now}::timestamp-"startedAt"))))::int WHERE "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND "clientId"=${clientId} AND "endedAt" IS NULL`;
   return;
  }
  if(window.closed)throw new AdHocError("Os apontamentos de hoje foram encerrados às 20h. Retome no próximo dia.",409);
  const client=await tx.client.findFirst({where:{id:clientId,organizationId:member.organizationId,active:true,...portfolio(member.userId)},select:{id:true}});
  if(!client)throw new AdHocError("Cliente não encontrado na sua carteira.",403);
  const active=await tx.$queryRaw<Array<{clientId:string}>>`SELECT "clientId" FROM "OperationAdHocTime" WHERE "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND "endedAt" IS NULL`;
  if(active[0]?.clientId===clientId)return;
  const regular=await tx.operationTimeEntry.findMany({where:{userId:member.userId,endedAt:null,activity:{organizationId:member.organizationId}},orderBy:{activityId:"asc"}});
  const ids=[...new Set(regular.map(entry=>entry.activityId))];
  if(ids.length)await tx.$queryRaw(Prisma.sql`SELECT id FROM "OperationActivity" WHERE "organizationId"=${member.organizationId} AND id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`);
  for(const entry of regular){const stopped=await tx.operationTimeEntry.updateMany({where:{id:entry.id,userId:member.userId,endedAt:null},data:{endedAt:now,seconds:Math.max(0,Math.floor((+now-+entry.startedAt)/1000))}});if(stopped.count){await tx.operationActivity.updateMany({where:{id:entry.activityId,status:"IN_PROGRESS",timeEntries:{none:{endedAt:null}}},data:{status:"PAUSED"}});await tx.operationEvent.create({data:{activityId:entry.activityId,userId:member.userId,type:"PAUSED",message:"Cronômetro pausado ao iniciar uma atividade avulsa."}});}}
  await pauseAdHocTimers(tx,member.organizationId,member.userId,now);
  await tx.$executeRaw`INSERT INTO "OperationAdHocTime" (id,"organizationId","userId","clientId",day,"startedAt") VALUES (${randomUUID()},${member.organizationId},${member.userId},${clientId},${window.day},${now})`;
 });
 return getAdHocDay(member);
}
export async function currentAdHocTimer(member:Member,now=new Date()){
 const window=adHocDay(now);
 if(window.closed)return null;
 const [row]=await prisma.$queryRaw<Array<{clientId:string;name:string;startedAt:Date;endedAt:Date|null;seconds:number;canResume:boolean}>>`
 WITH latest AS (SELECT * FROM "OperationAdHocTime" WHERE "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND day=${window.day} ORDER BY "startedAt" DESC,id DESC LIMIT 1)
 SELECT l."clientId",c.name,l."startedAt",l."endedAt",COALESCE(SUM(e.seconds) FILTER (WHERE e."endedAt" IS NOT NULL),0)::int AS seconds,
 (c.active AND (c."operationLeaderId"=${member.userId} OR c."payableResponsibleId"=${member.userId} OR c."receivableResponsibleId"=${member.userId} OR c."generalResponsibleId"=${member.userId} OR EXISTS (SELECT 1 FROM "OperationClientProcess" p WHERE p."clientId"=c.id AND p.active AND p."responsibleId"=${member.userId}))) AS "canResume"
 FROM latest l JOIN "Client" c ON c.id=l."clientId" AND c."organizationId"=${member.organizationId}
 JOIN "OperationAdHocTime" e ON e."clientId"=l."clientId" AND e."organizationId"=${member.organizationId} AND e."userId"=${member.userId} AND e.day=${window.day}
 GROUP BY l."clientId",c.id,l."startedAt",l."endedAt"`;
 if(!row)return null;
 return {lastAt:row.endedAt||row.startedAt,timer:{kind:"AD_HOC" as const,clientId:row.clientId,closesAt:window.closesAt,activityId:`ad-hoc:${window.day}:${row.clientId}`,title:"Atividades avulsas",clientName:row.name,status:row.endedAt?"PAUSED":"IN_PROGRESS",running:!row.endedAt,startedAt:row.endedAt?null:row.startedAt.toISOString(),seconds:Number(row.seconds),canPause:member.canEdit!==false,canResume:member.canEdit!==false&&row.canResume,canComplete:false}};
}
export async function adHocEntries(org:string,from:string,to:string,now=new Date(),userIds?:string[]):Promise<AnalyticsEntry[]>{
 const rows=await prisma.$queryRaw<Array<{id:string;day:string;clientId:string;userId:string;startedAt:Date;endedAt:Date|null;seconds:number;name:string;userName:string|null;email:string;cluster:string;notionSquad:string|null;serviceSquad:string|null}>>(Prisma.sql`
 SELECT e.*,c.name,c.cluster::text,c."notionSquad",c."serviceSquad"::text,u.name AS "userName",u.email
 FROM "OperationAdHocTime" e JOIN "Client" c ON c.id=e."clientId" AND c."organizationId"=e."organizationId" JOIN "User" u ON u.id=e."userId"
 WHERE e."organizationId"=${org} AND e.day>=${from} AND e.day<=${to}
 ${userIds?Prisma.sql`AND e."userId" IN (${userIds.length?Prisma.join(userIds):Prisma.sql`NULL`})`:Prisma.empty}
 ORDER BY e.day,e.id LIMIT 100001`);
 if(rows.length>100000)throw new AdHocError("Reduza o período para consultar todos os apontamentos avulsos.",422);
 const active=new Set(rows.filter(r=>!r.endedAt&&now<new Date(r.day+"T20:00:00-03:00")).map(r=>`${r.day}:${r.userId}:${r.clientId}`));
 return rows.map(raw=>{const row=boundedAdHocEntry(raw,now),person={id:row.userId,name:row.userName,email:row.email},activityId=`ad-hoc:${row.day}:${row.userId}:${row.clientId}`;return {id:row.id,activityId,userId:row.userId,startedAt:row.startedAt,endedAt:row.endedAt,seconds:Number(row.seconds),source:"AD_HOC",user:person,activity:{id:activityId,title:"Atividades avulsas",status:now>=new Date(row.day+"T20:00:00-03:00")?"COMPLETED":active.has(`${row.day}:${row.userId}:${row.clientId}`)?"IN_PROGRESS":"PAUSED",scheduledDate:row.day,createdAt:row.startedAt,dueAt:null,completedAt:null,responsibleId:row.userId,team:operationClientTeam(row as Parameters<typeof operationClientTeam>[0]),clientCluster:row.cluster,client:{id:row.clientId,name:row.name,cluster:row.cluster},process:{id:AD_HOC_PROCESS_ID,name:"Atividades avulsas"},responsible:person}};});
}
export async function getAdHocSummary(member:Member,from:string,to:string,now=new Date()):Promise<AdHocSummary>{
 if(!canManageOperations(member.role))throw new AdHocError("A consolidação é restrita à gestão.",403);
 let period;try{period=analyticsPeriod(from,to);}catch(error){throw new AdHocError(error instanceof Error?error.message:"Selecione um período válido.",400);}
 const users=member.role==="MANAGER"?await prisma.organizationMember.findMany({where:{organizationId:member.organizationId,role:{not:"CLIENT"},OR:[{userId:member.userId},{teamLeader:{userId:member.userId}}]},select:{userId:true}}):undefined;
 const entries=await adHocEntries(member.organizationId,from,to,now,users?.map(u=>u.userId));
 const index=new Map<string,AdHocSummary["rows"][number]>();
 for(const entry of entries){const identity=clientViewIdentity(entry.activity.client),seconds=entryAllocation(entry,period,now).seconds,row=index.get(identity.id)||{clientId:identity.id,client:identity.name,team:entry.activity.team,seconds:0,people:[]};row.seconds+=seconds;let person=row.people.find(p=>p.userId===entry.userId);if(!person){person={userId:entry.userId,name:entry.user.name||entry.user.email,seconds:0};row.people.push(person);}person.seconds+=seconds;index.set(row.clientId,row);}
 const rows=[...index.values()].sort((a,b)=>b.seconds-a.seconds||a.client.localeCompare(b.client,"pt-BR"));
 return {from,to,seconds:rows.reduce((s,r)=>s+r.seconds,0),rows};
}
