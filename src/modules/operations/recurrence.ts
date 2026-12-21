import {automaticRoutine,AUTOMATIC_POLICIES,type PaymentWindow} from "./automatic-routines";
import {paymentWindowOccurrence} from "./payment-windows";
import {matchesRecurrence} from "./recurrence-matcher";
export {matchesRecurrence} from "./recurrence-matcher";
import {reportRoutine,validReportCluster} from "./report-routine";
import {managerRoutine} from "./manager-owner";
import {operationOccurrenceDay} from "./business-days";
import {nextBusinessRoutine,previousBusinessRoutine,routineOccurrenceDay} from "./routine-calendar";
import {untouchedRoutineActivity} from "./activity-untouched";
import {operationToday} from "./activity-deadline";
import {routinePriority} from "./routine-policy";
import { operationClientTeam, canonicalTeam } from "./teams";
import { responsibleForProcess } from "./responsible";
import { prisma } from "@/lib/prisma";
import { activityInclude, createEvent } from "@/modules/operations/activity";

type RecurrenceData = {
  standardPolicy?:string;
  paymentWindows?:PaymentWindow[];
  reportCluster?:string;
  interval?: number;
  weekdays?: number[];
  monthDays?: number[];
  startDate?: string;
  endDate?: string | null;
  dueTime?: string;
  dailyMode?: "ALL_DAYS" | "BUSINESS_DAYS" | "CUSTOM_DAYS";
  holidayBehavior?: "KEEP" | "PREVIOUS_BUSINESS_DAY" | "NEXT_BUSINESS_DAY" | "SKIP";
};

export const startOfDay = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
export const dateKey = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,"0")}-${String(date.getUTCDate()).padStart(2,"0")}`;
const addDays = (date: Date, days: number) => { const d=startOfDay(date); d.setUTCDate(d.getUTCDate()+days); return d; };

function withDueTime(date:Date,dueTime?:string){return new Date(dateKey(date)+"T"+(dueTime||"18:00")+":00-03:00");}

async function holidaySet(organizationId: string, from: Date, to: Date) {
  const rows=await prisma.operationHoliday.findMany({where:{organizationId,date:{gte:addDays(from,-370),lte:addDays(to,370)}},select:{date:true}});
  return new Set(rows.map(r=>dateKey(r.date)));
}



function adjustedDate(type:string,data:RecurrenceData|undefined,original:Date,holidays:Set<string>){const day=data?.standardPolicy===AUTOMATIC_POLICIES.receiptPosting?paymentWindowOccurrence(dateKey(original),data.paymentWindows||[],holidays):routineOccurrenceDay(type,data,dateKey(original),holidays);return day?new Date(day+"T00:00:00Z"):null;}

export async function generateActivityForConfiguration(configurationId: string, sourceDate: Date, actorUserId?: string, preloadedHolidays?: Set<string>) {
  const configuration=await prisma.operationClientProcess.findUnique({where:{id:configurationId},include:{client:true,process:{include:{checklistTemplates:{orderBy:{position:"asc"}}}},responsible:true}});
  if(!configuration||!configuration.active) return null;
  if(!matchesRecurrence(configuration.recurrenceType,configuration.recurrenceData as RecurrenceData,sourceDate))return null;
  const cfg=(configuration.recurrenceData||{}) as RecurrenceData;
  const holidays=preloadedHolidays||await holidaySet(configuration.client.organizationId,addDays(sourceDate,-10),addDays(sourceDate,10));
  const scheduledDate=adjustedDate(configuration.recurrenceType,cfg,startOfDay(sourceDate),holidays);
  if(!scheduledDate||dateKey(scheduledDate)<operationToday()||(!previousBusinessRoutine(configuration.recurrenceType,cfg)&&cfg.startDate&&dateKey(scheduledDate)<cfg.startDate)) return null;
  const existing=await prisma.operationActivity.findUnique({where:{clientProcessId_occurrenceDate:{clientProcessId:configuration.id,occurrenceDate:scheduledDate}}});
  if(existing) return prisma.operationActivity.findUnique({where:{id:existing.id},include:activityInclude});

  let activity;let moved=false;let preserved=false;
  try {
    activity=await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operations-reset-"+configuration.client.organizationId}))`;
    const live=await tx.operationClientProcess.findFirst({where:{id:configuration.id,active:true,client:{organizationId:configuration.client.organizationId}},select:{id:true,updatedAt:true}});
    if(!live||(configuration.updatedAt&&live.updatedAt?.getTime()!==configuration.updatedAt.getTime()))return null;
    const [{inheritedOwner},{routineClientSuspended},{defaultClientManager}]=await Promise.all([import("./routine-ownership-server"),import("./routine-client-state"),import("./manager-owner-server")]);
    if(await routineClientSuspended(tx,configuration.client.organizationId,configuration.clientId))return null;
    // Reuse an untouched task anticipated under the former calendar rule.
    // Worked, deleted or historical occurrences are never recreated on Monday.
    const oldDay=nextBusinessRoutine(configuration.recurrenceType,cfg)?operationOccurrenceDay(dateKey(sourceDate),holidays):null;
    if(oldDay&&oldDay!==dateKey(scheduledDate)){
     await tx.$queryRaw`SELECT id FROM "OperationActivity" WHERE "clientProcessId"=${configuration.id} AND "organizationId"=${configuration.client.organizationId} AND "scheduledDate"=${new Date(oldDay+"T00:00Z")} FOR UPDATE`;
     const old=await tx.operationActivity.findUnique({where:{clientProcessId_occurrenceDate:{clientProcessId:configuration.id,occurrenceDate:new Date(oldDay+"T00:00Z")}},include:activityInclude});
     if(old){
      if(old.deletedAt||oldDay<operationToday()||!untouchedRoutineActivity(old)){preserved=true;return old;}
      moved=true;return tx.operationActivity.update({where:{id:old.id},data:{scheduledDate,occurrenceDate:scheduledDate,dueAt:withDueTime(scheduledDate,cfg.dueTime),legalDate:scheduledDate,competence:dateKey(scheduledDate).slice(0,7)},include:activityInclude});
     }
    }
    return tx.operationActivity.create({data:{organizationId:configuration.client.organizationId,clientId:configuration.clientId,processId:configuration.processId,clientProcessId:configuration.id,responsibleId:automaticRoutine(configuration.process.name)?configuration.responsibleId||(await (await import("./automatic-routines-server")).automaticDependencies(tx,configuration.client.organizationId,configuration.clientId,automaticRoutine(configuration.process.name)!,true)).owner:reportRoutine(configuration.process.name)?configuration.responsibleId||await (await import("./report-routine-server")).defaultReportOwner(tx,configuration.client.organizationId,configuration.clientId):managerRoutine(configuration.process.name)?configuration.responsibleId||await defaultClientManager(tx,configuration.client.organizationId,configuration.client):configuration.responsibleId || await inheritedOwner(tx,configuration.clientId,configuration.process.name) || responsibleForProcess(configuration.client, configuration.process),team:operationClientTeam(configuration.client)||canonicalTeam(configuration.team),scheduledDate,occurrenceDate:scheduledDate,title:configuration.process.name,department:configuration.process.department,description:configuration.process.description,dueAt:withDueTime(scheduledDate,cfg.dueTime),legalDate:scheduledDate,competence:dateKey(scheduledDate).slice(0,7),subjectToFine:configuration.process.subjectToFine,priority:routinePriority(configuration.process.name,configuration.priority) as typeof configuration.priority,clientCluster:reportRoutine(configuration.process.name)&&validReportCluster(cfg.reportCluster)?cfg.reportCluster:configuration.client.cluster,checklistItems:{create:configuration.process.checklistTemplates.map(i=>({templateId:i.id,title:i.title,description:i.description,mandatory:i.mandatory,requiresComment:i.requiresComment,requiresAttachment:i.requiresAttachment,allowedFileTypes:i.allowedFileTypes,allowDisregard:i.allowDisregard,position:i.position}))}},include:activityInclude});
   },{maxWait:10000,timeout:60000});
   if(!activity)return null;
  } catch(error) {
    if((error as {code?:string})?.code!=="P2002") throw error;
    activity=await prisma.operationActivity.findUnique({where:{clientProcessId_occurrenceDate:{clientProcessId:configuration.id,occurrenceDate:scheduledDate}},include:activityInclude});
    if(!activity) throw error;
  }
  const userId=actorUserId||configuration.responsibleId; if(userId&&!preserved) await createEvent(activity.id,userId,moved?"STATUS_CHANGED":"CREATED",moved?"Data da atividade ajustada para o próximo dia útil.":"Atividade gerada automaticamente pela recorrência.",{configurationId:configuration.id,sourceDate:dateKey(sourceDate),scheduledDate:dateKey(scheduledDate)});
  return activity;
}

export async function generateActivitiesRange(from: Date, to: Date, organizationId?: string, actorUserId?: string) {
  const configurations=await prisma.operationClientProcess.findMany({where:{active:true,...(organizationId?{client:{organizationId}}:{})},select:{id:true,recurrenceType:true,recurrenceData:true,client:{select:{organizationId:true}}}});
  const holidayCache=new Map<string,Set<string>>(); let created=0,skipped=0;
  for(const orgId of new Set(configurations.map(c=>c.client.organizationId))) holidayCache.set(orgId,await holidaySet(orgId,addDays(from,-10),addDays(to,10)));
  for(const c of configurations){const cfg=c.recurrenceData as RecurrenceData,holidays=holidayCache.get(c.client.organizationId)!;
   for(let d=addDays(from,nextBusinessRoutine(c.recurrenceType,cfg)?-370:0);d<=addDays(to,previousBusinessRoutine(c.recurrenceType,cfg)?370:0);d=addDays(d,1)){
    if(!matchesRecurrence(c.recurrenceType,cfg,d)){skipped++;continue;}
    const scheduledDate=adjustedDate(c.recurrenceType,cfg,d,holidays);if(!scheduledDate||scheduledDate<startOfDay(from)||previousBusinessRoutine(c.recurrenceType,cfg)&&scheduledDate>startOfDay(to)){skipped++;continue;}
    const before=await prisma.operationActivity.count({where:{clientProcessId:c.id,occurrenceDate:scheduledDate}});
    const result=await generateActivityForConfiguration(c.id,d,actorUserId,holidays);if(result&&!before)created++;else skipped++;
   }
  }
  return {created,skipped,from:dateKey(from),to:dateKey(to)};
}

export async function generateFutureActivities(days=90,organizationId?:string,actorUserId?:string){const from=new Date(operationToday()+"T12:00Z");return generateActivitiesRange(from,addDays(from,Math.max(1,days)),organizationId,actorUserId);}

export async function generateActivitiesForConfigurationRange(configurationId:string,from:Date,to:Date,actorUserId?:string){
  const configuration=await prisma.operationClientProcess.findUnique({where:{id:configurationId},select:{id:true,recurrenceType:true,recurrenceData:true,client:{select:{organizationId:true}}}});
  if(!configuration) return {created:0,skipped:0,from:dateKey(from),to:dateKey(to)};
  const holidays=await holidaySet(configuration.client.organizationId,addDays(from,-10),addDays(to,10));
  let created=0,skipped=0;
  const cfg=configuration.recurrenceData as RecurrenceData;
  for(let d=addDays(from,nextBusinessRoutine(configuration.recurrenceType,cfg)?-370:0);d<=addDays(to,previousBusinessRoutine(configuration.recurrenceType,cfg)?370:0);d=addDays(d,1)){
    if(!matchesRecurrence(configuration.recurrenceType,cfg,d)){skipped++;continue;}
    const scheduledDate=adjustedDate(configuration.recurrenceType,cfg,d,holidays);if(!scheduledDate||scheduledDate<startOfDay(from)||previousBusinessRoutine(configuration.recurrenceType,cfg)&&scheduledDate>startOfDay(to)){skipped++;continue;}
    const result=await generateActivityForConfiguration(configuration.id,d,actorUserId,holidays);
    if(result) created++; else skipped++;
  }
  return {created,skipped,from:dateKey(from),to:dateKey(to)};
}
