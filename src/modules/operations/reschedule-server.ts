import "server-only";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import type {getOperationMember} from "./auth";
import {activityDueDay,operationDayRange} from "./activity-deadline";
import {operationBusinessDay} from "./business-days";
import {pendingDisregard} from "./disregard-policy";
import {OperationTimerError} from "./timer-server";
import {requireActivityTransfer,transferActivityScope} from "./transfer-server";
import {activityTransferDay,type ActivityReschedule} from "./transfer-model";

type Member=NonNullable<Awaited<ReturnType<typeof getOperationMember>>>;
/** Keep the original deadline's Brasília clock time, without shifting calendar dates via UTC. */
export function remappedDeadline(day:string,dueAt:Date|null){
 if(!dueAt)return null;
 const time=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(dueAt);
 return new Date(day+"T"+time+"."+String(dueAt.getUTCMilliseconds()).padStart(3,"0")+"-03:00");
}
export async function rescheduleActivities(member:Member,input:ActivityReschedule){
 requireActivityTransfer(member);
 if(!activityTransferDay.safeParse(input.day).success)throw new OperationTimerError("Selecione uma data válida.",400);
 const ids=input.activities.map(item=>item.id),scheduledDate=operationDayRange(input.day).gte;
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operations-reset-"+member.organizationId}))`;
  const holidays=await tx.operationHoliday.findMany({where:{organizationId:member.organizationId,date:operationDayRange(input.day)},select:{date:true}});
  if(!operationBusinessDay(input.day,new Set(holidays.map(item=>item.date.toISOString().slice(0,10)))))throw new OperationTimerError("Selecione um dia útil, sem feriado, para remanejar as atividades.",400);
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "OperationActivity" WHERE "organizationId"=${member.organizationId} AND id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`);
  const activities=await tx.operationActivity.findMany({where:transferActivityScope(member,ids),select:{id:true,updatedAt:true,status:true,scheduledDate:true,dueAt:true,occurrenceDate:true,clientProcessId:true,disregardReview:true}});
  const versions=new Map(input.activities.map(item=>[item.id,item.updatedAt]));
  if(activities.length!==ids.length||activities.some(item=>versions.get(item.id)!==item.updatedAt.toISOString()||pendingDisregard(item.disregardReview)))throw new OperationTimerError("Uma atividade foi alterada, concluída, transferida ou está aguardando aprovação. Atualize a seleção para conferir.",409);
  const changed=activities.filter(item=>activityDueDay(item)!==input.day),changedIds=changed.map(item=>item.id);
  if(!changed.length)return {rescheduledIds:[],unchanged:activities.length,pausedTimers:0};
  const now=new Date(),timers=await tx.operationTimeEntry.findMany({where:{activityId:{in:changedIds},endedAt:null},select:{id:true,startedAt:true}});
  let pausedTimers=0;
  for(const timer of timers){const result=await tx.operationTimeEntry.updateMany({where:{id:timer.id,endedAt:null},data:{endedAt:now,seconds:Math.max(0,Math.floor((+now-+timer.startedAt)/1000))}});pausedTimers+=result.count;}
  const values=Prisma.join(changed.map(item=>Prisma.sql`(${item.id},${remappedDeadline(input.day,item.dueAt)}::timestamp)`));
  const updated=await tx.$executeRaw(Prisma.sql`UPDATE "OperationActivity" a SET "scheduledDate"=${scheduledDate},"dueAt"=v.deadline,"rescheduledAt"=${now},"updatedAt"=${now},
   "occurrenceDate"=CASE WHEN a."clientProcessId" IS NOT NULL THEN COALESCE(a."occurrenceDate",a."scheduledDate") ELSE a."occurrenceDate" END,
   status=CASE WHEN a.status='IN_PROGRESS' THEN 'PAUSED'::"OperationActivityStatus" ELSE a.status END
   FROM (VALUES ${values}) AS v(id,deadline) WHERE a.id=v.id AND a."organizationId"=${member.organizationId}`);
  if(updated!==changedIds.length)throw new OperationTimerError("A seleção mudou durante o remanejamento. Atualize a lista.",409);
  await tx.operationEvent.createMany({data:changed.map(item=>({activityId:item.id,userId:member.userId,type:"STATUS_CHANGED" as const,message:`${member.user.name||member.user.email} remanejou a atividade de ${activityDueDay(item)?.split("-").reverse().join("/")||"Sem data"} para ${input.day.split("-").reverse().join("/")}.${input.reason?` Observação: ${input.reason}`:""}`,metadata:{action:"RESCHEDULE_ACTIVITY",fromScheduledDate:item.scheduledDate?.toISOString()||null,fromDueAt:item.dueAt?.toISOString()||null,toDay:input.day,reason:input.reason,batch:ids.length>1}}))});
  return {rescheduledIds:changedIds,unchanged:activities.length-changed.length,pausedTimers};
 },{maxWait:10000,timeout:30000});
}
