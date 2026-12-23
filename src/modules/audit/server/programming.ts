import {prisma} from "@/lib/prisma";
import {fortnightAudit} from "@/modules/operations/report-routine";
export async function auditProgramming(organizationId:string,clientId:string,value:unknown){
 if(value===undefined||value===null||value==="")return null;
 if(typeof value!=="string"||value.length>200)throw Error("Programação de auditoria inválida.");
 const activity=await prisma.operationActivity.findFirst({where:{id:value,organizationId,clientId,deletedAt:null,status:{not:"DISREGARDED"}},select:{id:true,scheduledDate:true,dueAt:true,process:{select:{name:true}},clientProcess:{select:{recurrenceType:true,recurrenceData:true}},responsibleId:true}});
 if(!activity||!fortnightAudit({process:activity.process,recurrenceType:activity.clientProcess?.recurrenceType,recurrenceData:activity.clientProcess?.recurrenceData}))throw Error("Esta programação não está disponível para a auditoria deste cliente. Atualize a carteira.");
 return {activityId:activity.id,scheduledDay:activity.scheduledDate?.toISOString().slice(0,10)||null,dueAt:activity.dueAt?.toISOString()||null,responsibleId:activity.responsibleId};
}
/** Capture each bulk client's real routine cycle when the batch is created. */
export async function auditProgrammingForClients(organizationId:string,clientIds:string[],day:string){
 const result=new Map<string,{activityId:string;scheduledDay:string;dueAt:string|null;responsibleId:string|null}>();
 if(!clientIds.length)return result;
 const start=new Date(day.slice(0,7)+"-01T00:00:00-03:00"),end=new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),1,3)),scheduledStart=new Date(day.slice(0,7)+"-01T00:00:00Z"),scheduledEnd=new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),1));
 const rows=await prisma.operationActivity.findMany({where:{organizationId,clientId:{in:clientIds},deletedAt:null,status:{not:"DISREGARDED"},process:{active:true,name:{contains:"auditor",mode:"insensitive"}},AND:[{OR:[{clientProcessId:null},{clientProcess:{active:true}}]},{OR:[{scheduledDate:{gte:scheduledStart,lt:scheduledEnd}},{scheduledDate:null,dueAt:{gte:start,lt:end}}]}]},select:{id:true,clientId:true,scheduledDate:true,dueAt:true,responsibleId:true,process:{select:{name:true}},clientProcess:{select:{recurrenceType:true,recurrenceData:true}}}});
 const localDay=(date:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
 const candidates=rows.filter(row=>fortnightAudit({process:row.process,recurrenceType:row.clientProcess?.recurrenceType,recurrenceData:row.clientProcess?.recurrenceData})).map(row=>({...row,scheduledDay:row.scheduledDate?.toISOString().slice(0,10)||localDay(row.dueAt!)}));
 for(const id of clientIds){const items=candidates.filter(row=>row.clientId===id).sort((a,b)=>a.scheduledDay.localeCompare(b.scheduledDay)||a.id.localeCompare(b.id)),item=items.filter(row=>row.scheduledDay<=day).at(-1)||items[0];if(item)result.set(id,{activityId:item.id,scheduledDay:item.scheduledDay,dueAt:item.dueAt?.toISOString()||null,responsibleId:item.responsibleId});}
 return result;
}
