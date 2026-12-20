import {prisma} from "@/lib/prisma";
import {fortnightAudit} from "@/modules/operations/report-routine";
export async function auditProgramming(organizationId:string,clientId:string,value:unknown){
 if(value===undefined||value===null||value==="")return null;
 if(typeof value!=="string"||value.length>200)throw Error("Programação de auditoria inválida.");
 const activity=await prisma.operationActivity.findFirst({where:{id:value,organizationId,clientId,deletedAt:null,status:{not:"DISREGARDED"}},select:{id:true,scheduledDate:true,dueAt:true,process:{select:{name:true}},clientProcess:{select:{recurrenceType:true,recurrenceData:true}},responsibleId:true}});
 if(!activity||!fortnightAudit({process:activity.process,recurrenceType:activity.clientProcess?.recurrenceType,recurrenceData:activity.clientProcess?.recurrenceData}))throw Error("Esta programação não está disponível para a auditoria deste cliente. Atualize a carteira.");
 return {activityId:activity.id,scheduledDay:activity.scheduledDate?.toISOString().slice(0,10)||null,dueAt:activity.dueAt?.toISOString()||null,responsibleId:activity.responsibleId};
}
