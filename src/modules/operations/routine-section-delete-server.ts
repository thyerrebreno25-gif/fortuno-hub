import 'server-only';
import {createHash,randomUUID} from 'node:crypto';
import {prisma} from '@/lib/prisma';
import type {Prisma} from '@/generated/prisma/client';
import {canManageOperations,type getOperationMember} from './auth';
import {OperationTimerError} from './timer-server';
import {operationToday} from './activity-deadline';
import {untouchedRoutineActivity} from './activity-untouched';
import {routineColumns} from './routine-matrix';

type Member=NonNullable<Awaited<ReturnType<typeof getOperationMember>>>;
type Database=Pick<Prisma.TransactionClient,'operationProcess'|'operationClientProcess'|'operationActivity'>;
function authorize(member:Member){if(!canManageOperations(member.role)||member.canEdit===false)throw new OperationTimerError('Sem permissão para excluir seções.',403);}
async function snapshot(db:Database,member:Member,id:string){
 const process=await db.operationProcess.findFirst({where:{id,organizationId:member.organizationId,active:true}});
 if(!process)throw new OperationTimerError('Seção não encontrada ou já excluída.',404);
 if(!routineColumns([process]).some(column=>column.id===`process-${id}`&&column.processId===id))throw new OperationTimerError('Esta é uma seção padrão. Desmarque a rotina nos clientes para interrompê-la.',400);
 const today=operationToday(),tomorrow=new Date(+new Date(today+'T00:00:00Z')+86400000);
 const [configurations,activities,total]=await Promise.all([
  db.operationClientProcess.findMany({where:{processId:id,active:true,client:{organizationId:member.organizationId}},select:{id:true,clientId:true,updatedAt:true},orderBy:{id:'asc'},take:20001}),
  db.operationActivity.findMany({where:{organizationId:member.organizationId,processId:id,clientProcessId:{not:null},deletedAt:null,scheduledDate:{gte:tomorrow}},select:{id:true,updatedAt:true,status:true,rescheduledAt:true,scheduledDate:true,dueAt:true,disregardReview:true,timeEntries:{select:{id:true}},comments:{select:{id:true}},attachments:{select:{id:true}},checklistItems:{select:{completed:true,disregardedAt:true,comment:true}}},orderBy:{id:'asc'},take:20001}),
  db.operationActivity.count({where:{organizationId:member.organizationId,processId:id,deletedAt:null}}),
 ]);
 if(configurations.length>20000||activities.length>20000)throw new OperationTimerError('A seção tem mais de 20.000 registros. Reduza a programação antes de excluir.',422);
 const removable=activities.filter(activity=>untouchedRoutineActivity(activity)&&(!activity.dueAt||operationToday(activity.dueAt)>today));
 const fingerprint=createHash('sha256').update(JSON.stringify([today,process.updatedAt,total,configurations,removable.map(activity=>[activity.id,activity.updatedAt])])).digest('hex');
 return {process,configurations,removable,impact:{name:process.name,clients:new Set(configurations.map(row=>row.clientId)).size,routines:configurations.length,removedActivities:removable.length,preservedActivities:total-removable.length,fingerprint}};
}
export async function previewRoutineSectionDeletion(member:Member,id:string){authorize(member);return (await snapshot(prisma,member,id)).impact;}
export async function deleteRoutineSection(member:Member,id:string,input:{fingerprint:string;confirmation:string;reason:string}){
 authorize(member);
 if(input.reason.trim().length<5||input.reason.length>2000||input.confirmation.trim().toUpperCase()!=='EXCLUIR SEÇÃO'||!/^[a-f0-9]{64}$/.test(input.fingerprint))throw new OperationTimerError('Informe a justificativa e digite EXCLUIR SEÇÃO para confirmar.',400);
 return prisma.$transaction(async tx=>{
  // Same lock used by generation/configuration changes: no new occurrence can slip into the removal.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ 'operations-reset-'+member.organizationId }))`;
  await tx.$queryRaw`SELECT id FROM "OperationProcess" WHERE id=${id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
  await tx.$queryRaw`SELECT cp.id FROM "OperationClientProcess" cp JOIN "Client" c ON c.id=cp."clientId" WHERE cp."processId"=${id} AND c."organizationId"=${member.organizationId} ORDER BY cp.id FOR UPDATE OF cp`;
  const tomorrow=new Date(+new Date(operationToday()+'T00:00:00Z')+86400000);
  await tx.$queryRaw`SELECT id FROM "OperationActivity" WHERE "processId"=${id} AND "organizationId"=${member.organizationId} AND "clientProcessId" IS NOT NULL AND "deletedAt" IS NULL AND "scheduledDate">=${tomorrow} ORDER BY id LIMIT 20001 FOR UPDATE`;
  const current=await snapshot(tx,member,id);
  if(current.impact.fingerprint!==input.fingerprint)throw new OperationTimerError('A seção ou suas atividades mudaram. Confira o impacto novamente.',409);
  const now=new Date(),ids=current.removable.map(row=>row.id),auditId=randomUUID();
  for(let offset=0;offset<ids.length;offset+=500){
   const batch=ids.slice(offset,offset+500);
   const changed=await tx.operationActivity.updateMany({where:{id:{in:batch},organizationId:member.organizationId,processId:id,deletedAt:null},data:{deletedAt:now,deletedById:member.userId,deletionReason:'Seção excluída: '+input.reason.trim()}});
   if(changed.count!==batch.length)throw new OperationTimerError('As atividades mudaram. Confira a seção novamente.',409);
   await tx.operationEvent.createMany({data:batch.map(activityId=>({activityId,userId:member.userId,type:'ACTIVITY_DELETED' as const,message:'Atividade futura não iniciada retirada pela exclusão da seção.',metadata:{reason:input.reason.trim(),sectionId:id,auditId}}))});
  }
  await tx.operationClientProcess.updateMany({where:{processId:id,active:true,client:{organizationId:member.organizationId}},data:{active:false}});
  // Archive instead of deleting: activity/checklist relations and all indicators remain intact.
  await tx.operationProcess.update({where:{id},data:{active:false,normalizedName:current.process.normalizedName+':ARCHIVED:'+id}});
  await tx.auditLog.create({data:{id:auditId,userId:member.userId,entity:'OperationProcess',entityId:id,action:'ROUTINE_SECTION_DELETED',beforeData:{name:current.process.name,normalizedName:current.process.normalizedName,configurationIds:current.configurations.map(row=>row.id)},afterData:{organizationId:member.organizationId,reason:input.reason.trim(),removedActivityIds:ids,preserveThrough:operationToday(),preservedActivities:current.impact.preservedActivities}}});
  return {ok:true,...current.impact};
 },{maxWait:10000,timeout:50000});
}
