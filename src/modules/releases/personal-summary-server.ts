import 'server-only';
import {adHocEntries} from '@/modules/operations/ad-hoc-server';
import {prisma} from '@/lib/prisma';
import {analyticsPeriod,shiftDay,entryAllocation} from '@/modules/operations/analytics';
import {overdueActivityDates} from '@/modules/operations/activity-deadline';
import type {PersonalDailySummary} from './personal-summary';
export async function personalDailySummary(organizationId:string,userId:string,day:string,name:string,now:Date):Promise<PersonalDailySummary>{
 const previous=shiftDay(day,-1),period=analyticsPeriod(previous,previous);
 const common={organizationId,responsibleId:userId,deletedAt:null};
 const overdue={...common,OR:[...overdueActivityDates(new Date(day+'T12:00:00-03:00')).OR,{scheduledDate:null,dueAt:null,createdAt:{lt:period.end}}]};
 const actionable={...overdue,status:{in:['OPEN','IN_PROGRESS','PAUSED'] as ('OPEN'|'IN_PROGRESS'|'PAUSED')[]}};
 const [completed,pending,blocked,items,entries,avulsa]=await Promise.all([
 prisma.operationEvent.groupBy({by:['activityId'],where:{userId,type:'COMPLETED',createdAt:{gte:period.start,lt:period.end},activity:{organizationId}}}),
 prisma.operationActivity.count({where:actionable}),
 prisma.operationActivity.count({where:{...overdue,status:'BLOCKED'}}),
 prisma.operationActivity.findMany({where:actionable,select:{id:true,title:true,client:{select:{name:true}}},orderBy:[{dueAt:'asc'},{id:'asc'}],take:5}),
 prisma.operationTimeEntry.findMany({where:{userId,activity:{organizationId,deletedAt:null},startedAt:{lt:period.end},endedAt:{gte:period.start}},select:{startedAt:true,endedAt:true,seconds:true,source:true}}),
 adHocEntries(organizationId,previous,previous,now,[userId]),
 ]);
 return {day:previous,name,completed:completed.length,pending,blocked,seconds:[...entries,...avulsa].reduce((total,entry)=>total+entryAllocation(entry,period,now).seconds,0),items:items.map(item=>({id:item.id,title:item.title,client:item.client.name}))};
}
