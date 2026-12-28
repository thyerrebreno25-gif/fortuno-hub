import "server-only";
import {prisma} from "@/lib/prisma";
import {automaticRoutine,automaticSchedule,AUTOMATIC_POLICIES} from "./automatic-routines";
import {automaticDependencies} from "./automatic-routines-server";
import {operationToday} from "./activity-deadline";
import {editRoutine} from "./routine-edit-server";
import type {getOperationMember} from "./auth";
import type {RoutineEdit} from "./edit-model";

type Member=NonNullable<Awaited<ReturnType<typeof getOperationMember>>>;
type Row={id:string;clientId:string;updatedAt:Date;responsibleId:string|null;team:string|null;priority:RoutineEdit["priority"];notifyClient:boolean;auditEnabled:boolean;recurrenceData:unknown;process:{name:string}};
export async function refreshAutomaticRoutine(member:Member,row:Row){
 const kind=automaticRoutine(row.process.name);if(!kind)return false;
 const data=(row.recurrenceData||{}) as Partial<RoutineEdit["recurrenceData"]>&{standardCalendarReady?:boolean};
 if(kind==="receiptPosting"&&data.receiptCalendarMode==="INDEPENDENT")return false;
 const dependencies=await automaticDependencies(prisma,member.organizationId,row.clientId,kind,true,row.responsibleId);
 const schedule=automaticSchedule(kind,data.startDate||operationToday(),dependencies.windows,data.dueTime||"18:00");
 if(data.standardCalendarReady&&data.standardPolicy===AUTOMATIC_POLICIES[kind]&&JSON.stringify(data.paymentWindows||[])===JSON.stringify(schedule.recurrenceData.paymentWindows||[]))return false;
 // Only future untouched tasks are normalized. Existing explicit owners stay independent.
 await editRoutine(member,row.id,{expectedUpdatedAt:row.updatedAt.toISOString(),responsibleId:row.responsibleId,team:row.team,priority:row.priority,notifyClient:row.notifyClient,auditEnabled:row.auditEnabled,...schedule},{futureOnly:true});
 return true;
}
/** Run after the source transaction commits, never while holding its advisory lock. */
export async function refreshReceiptWindows(member:Member,clientId:string){
 const rows=await prisma.operationClientProcess.findMany({where:{active:true,clientId,client:{organizationId:member.organizationId}},include:{process:{select:{name:true}}},orderBy:{id:"asc"}});
 for(const row of rows)if(automaticRoutine(row.process.name)==="receiptPosting")await refreshAutomaticRoutine(member,row);
}
export async function refreshReceiptWindowsSafely(member:Member,clientId:string){
 try{await refreshReceiptWindows(member,clientId);return undefined;}
 catch{return "Agenda salva. A atualização dos lançamentos de recebimento ficou pendente; reabra Rotinas configuradas para retomar.";}
}
