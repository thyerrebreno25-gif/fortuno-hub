import {routineClientStates} from "@/modules/operations/routine-client-state";
import {automaticRoutine} from "@/modules/operations/automatic-routines";
import {refreshAutomaticRoutine} from "@/modules/operations/automatic-routines-refresh";
import {reportRoutine,reportRoutineSchedule,validReportCluster,REPORT_POLICY} from "@/modules/operations/report-routine";
import {editRoutine} from "@/modules/operations/routine-edit-server";
import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getOperationMember,canManageOperations} from "@/modules/operations/auth";
import {nextBusinessRoutine,previousBusinessRoutine} from "@/modules/operations/routine-calendar";
import {operationToday} from "@/modules/operations/activity-deadline";
import {shiftDay} from "@/modules/operations/analytics";
import {generateActivitiesForConfigurationRange} from "@/modules/operations/recurrence";
export const maxDuration=60;

/** Bounded, resumable refresh of schedules saved under the former off-day rule. */
export async function POST(request:Request){
 try{
  const member=await getOperationMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
  if(!canManageOperations(member.role)||member.canEdit===false)return NextResponse.json({error:"Sem permissão para atualizar a agenda."},{status:403});
  const body=await request.json().catch(()=>({})) as {after?:unknown};
  if(body.after!==undefined&&(typeof body.after!=="string"||body.after.length>100))return NextResponse.json({error:"Cursor inválido."},{status:400});
  const rows=await prisma.operationClientProcess.findMany({where:{active:true,client:{organizationId:member.organizationId},...(body.after?{id:{gt:body.after as string}}:{})},select:{id:true,clientId:true,updatedAt:true,recurrenceType:true,recurrenceData:true,responsibleId:true,team:true,priority:true,notifyClient:true,auditEnabled:true,createdAt:true,process:{select:{name:true}},client:{select:{cluster:true}}},orderBy:{id:"asc"}});
  const suspended=new Set((await routineClientStates(member.organizationId)).filter(state=>state.suspended).map(state=>state.clientId));
  const pending=rows.filter(row=>{if(suspended.has(row.clientId))return false;const data=(row.recurrenceData||{}) as {interval?:number;holidayBehavior?:string;monthDays?:number[];standardPolicy?:string;reportPolicy?:string};return Boolean(automaticRoutine(row.process?.name))||reportRoutine(row.process?.name)&&!(row.recurrenceData as {reportCalendarReady?:boolean})?.reportCalendarReady||nextBusinessRoutine(row.recurrenceType,data)&&data.holidayBehavior!=="NEXT_BUSINESS_DAY"||previousBusinessRoutine(row.recurrenceType,data)&&data.holidayBehavior!=="PREVIOUS_BUSINESS_DAY";});
  const batch=pending.slice(0,3);let changed=0;
  const today=operationToday();
  for(const row of batch){
   if(automaticRoutine(row.process?.name)){if(await refreshAutomaticRoutine(member,row))changed++;continue;}
   if(reportRoutine(row.process?.name)){
    const data=(row.recurrenceData||{}) as {reportCluster?:unknown;reportPolicy?:string;startDate?:string;dueTime?:string};
    const cluster=validReportCluster(data.reportCluster)?data.reportCluster:row.client.cluster;
    if(!validReportCluster(cluster))throw new Error("Cluster do envio não definido.");
    if(data.reportPolicy!==REPORT_POLICY){
     await editRoutine(member,row.id,{expectedUpdatedAt:row.updatedAt.toISOString(),responsibleId:row.responsibleId,team:row.team,priority:row.priority,notifyClient:row.notifyClient,auditEnabled:row.auditEnabled,...reportRoutineSchedule(cluster,data.startDate||row.createdAt.toISOString().slice(0,10),data.dueTime||"18:00")});
    }
    const live=await prisma.operationClientProcess.findFirst({where:{id:row.id,active:true,client:{organizationId:member.organizationId}},select:{updatedAt:true,recurrenceData:true}});
    if(!live)continue;
    // Mark ready only after generation, so a failed attempt remains resumable.
    await generateActivitiesForConfigurationRange(row.id,new Date(today+"T12:00Z"),new Date(shiftDay(today,89)+"T12:00Z"),member.userId);
    const saved=await prisma.operationClientProcess.updateMany({where:{id:row.id,active:true,updatedAt:live.updatedAt,client:{organizationId:member.organizationId}},data:{recurrenceData:{...(live.recurrenceData as Record<string,unknown>||{}),reportCalendarReady:true} as never}});
    changed+=saved.count;continue;
   }
   if(previousBusinessRoutine(row.recurrenceType,row.recurrenceData as never)){
    await editRoutine(member,row.id,{expectedUpdatedAt:row.updatedAt.toISOString(),responsibleId:row.responsibleId,team:row.team,priority:row.priority,notifyClient:row.notifyClient,auditEnabled:row.auditEnabled,recurrenceType:row.recurrenceType,recurrenceData:{...(row.recurrenceData as object),holidayBehavior:"PREVIOUS_BUSINESS_DAY"}} as never,{futureOnly:true});
    await generateActivitiesForConfigurationRange(row.id,new Date(today+"T12:00Z"),new Date(shiftDay(today,89)+"T12:00Z"),member.userId);changed++;continue;
   }
   await generateActivitiesForConfigurationRange(row.id,new Date(today+"T12:00Z"),new Date(shiftDay(today,89)+"T12:00Z"),member.userId);
   const result=await prisma.operationClientProcess.updateMany({where:{id:row.id,active:true,updatedAt:row.updatedAt,client:{organizationId:member.organizationId}},data:{recurrenceData:{...(row.recurrenceData as Record<string,unknown>||{}),holidayBehavior:"NEXT_BUSINESS_DAY"} as never}});
   changed+=result.count;
  }
  return NextResponse.json({changed,next:pending.length>batch.length?batch.at(-1)!.id:null});
 }catch{return NextResponse.json({error:"A atualização do calendário ficou pendente. Reabra Rotinas configuradas para retomar com segurança."},{status:503});}
}
