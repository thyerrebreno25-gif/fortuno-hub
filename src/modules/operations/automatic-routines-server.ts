import "server-only";
import type {Prisma} from "@/generated/prisma/client";
import {automaticRoutine,automaticSchedule,independentReceiptSchedule,paymentWindowSource,type AutomaticRoutine,type PaymentWindow} from "./automatic-routines";
import type {RoutineEdit} from "./edit-model";
import {reportRoutine} from "./report-routine";
import {defaultReportOwner} from "./report-routine-server";
import {reconciliationOwner} from "./routine-ownership";
import {OperationTimerError} from "./timer-server";
type Database=Pick<Prisma.TransactionClient,"operationClientProcess"|"organizationMember">;
export async function automaticDependencies(db:Database,organizationId:string,clientId:string,kind:AutomaticRoutine,allowEmptyWindows=false,ownerOverride?:string|null){
 const routines=await db.operationClientProcess.findMany({where:{clientId,active:true,client:{organizationId}},include:{process:{select:{name:true}}},orderBy:{id:"asc"}});
 let owner:string|null=null;
 try{
  if(ownerOverride)owner=ownerOverride;
  else if(kind==="accountingInfo"){
   const reports=routines.filter(row=>reportRoutine(row.process.name)),ids=[...new Set(reports.map(row=>row.responsibleId).filter((id):id is string=>Boolean(id)))];
   if(ids.length>1)throw new Error("Há responsáveis diferentes no envio de relatório deste cliente. Unifique o responsável antes de ativar o envio à contabilidade.");
   owner=ids[0]||(reports.length?await defaultReportOwner(db,organizationId,clientId):null);
  }else owner=reconciliationOwner(routines,clientId,"receipts");
 }catch(error){throw new OperationTimerError((error as Error).message,409);}
 if(owner&&!await db.organizationMember.findFirst({where:{organizationId,userId:owner,role:{not:"CLIENT"}},select:{userId:true}}))owner=null;
 const windows:PaymentWindow[]=[];
 for(const row of routines.filter(row=>paymentWindowSource(row.process.name))){
  const raw=(row.recurrenceData||{}) as Record<string,Prisma.JsonValue>,data:PaymentWindow["recurrenceData"]={};
  for(const key of ["startDate","endDate","dueTime","interval","dailyMode","weekdays","monthDays","holidayBehavior"])if(raw[key]!==undefined)data[key]=raw[key] as PaymentWindow["recurrenceData"][string];
  const window={recurrenceType:row.recurrenceType,recurrenceData:data};if(!windows.some(other=>JSON.stringify(other)===JSON.stringify(window)))windows.push(window);
 }
 if(kind==="receiptPosting"&&!windows.length&&!allowEmptyWindows)throw new OperationTimerError("Configure primeiro os dias da agenda de pagamentos deste cliente.",409);
 return {owner,windows};
}
export async function automaticRoutineSchedule(db:Database,organizationId:string,clientId:string,name:string,anchor:string,dueTime="18:00",allowEmptyWindows=false,ownerOverride?:string|null,requested?:Pick<RoutineEdit,"recurrenceType"|"recurrenceData">){
 const kind=automaticRoutine(name);if(!kind)return null;
 const independent=kind==="receiptPosting"&&requested?.recurrenceData.receiptCalendarMode==="INDEPENDENT";
 const dependencies=await automaticDependencies(db,organizationId,clientId,kind,allowEmptyWindows||independent,ownerOverride);
 if(independent)return {...independentReceiptSchedule(requested),defaultOwner:dependencies.owner};
 return {...automaticSchedule(kind,anchor,dependencies.windows,dueTime),defaultOwner:dependencies.owner};
}
