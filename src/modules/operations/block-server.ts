import 'server-only';
import {Prisma} from '@/generated/prisma/client';
import {prisma} from '@/lib/prisma';
import type {getOperationMember} from './auth';
import {transferActivityScope,requireActivityTransfer} from './transfer-server';
import {OperationTimerError} from './timer-server';
import {pendingDisregard} from './disregard-policy';
import {blockedActivityMessage} from './event-history';
type Member=NonNullable<Awaited<ReturnType<typeof getOperationMember>>>;
export async function blockOperationActivities(member:Member,activities:Array<{id:string;updatedAt:string}>,reason:string){
 requireActivityTransfer(member);if(!reason.trim()||reason.length>2000)throw new OperationTimerError('Informe a justificativa do impedimento.',400);
 const ids=activities.map(row=>row.id),versions=new Map(activities.map(row=>[row.id,row.updatedAt]));
 if(!ids.length||ids.length>1500||new Set(ids).size!==ids.length)throw new OperationTimerError('Confira as atividades selecionadas.',400);
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'operations-reset-'+member.organizationId}))`;
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "OperationActivity" WHERE "organizationId"=${member.organizationId} AND id IN (${Prisma.join([...ids].sort())}) ORDER BY id FOR UPDATE`);
  const current=await tx.operationActivity.findMany({where:transferActivityScope(member,ids),select:{id:true,updatedAt:true,disregardReview:true}});
  if(current.length!==ids.length||current.some(row=>versions.get(row.id)!==row.updatedAt.toISOString()||pendingDisregard(row.disregardReview)))throw new OperationTimerError('Uma atividade mudou ou aguarda aprovação. Atualize a seleção antes de impedir.',409);
  const now=new Date(),entries=await tx.operationTimeEntry.findMany({where:{activityId:{in:ids},endedAt:null}});
  for(const entry of entries)await tx.operationTimeEntry.updateMany({where:{id:entry.id,endedAt:null},data:{endedAt:now,seconds:Math.max(0,Math.floor((+now-+entry.startedAt)/1000))}});
  const changed=await tx.operationActivity.updateMany({where:transferActivityScope(member,ids),data:{status:'BLOCKED',blockedReason:reason.trim()}});
  if(changed.count!==ids.length)throw new OperationTimerError('A seleção foi alterada. Nenhuma alteração foi confirmada.',409);
  await tx.operationEvent.createMany({data:ids.map(activityId=>({activityId,userId:member.userId,type:'BLOCKED' as const,message:blockedActivityMessage(member.user.name||member.user.email,reason,ids.length>1),metadata:{reason:reason.trim(),batch:ids.length>1}}))});
  return {blocked:ids.length,pausedTimers:entries.length};
 },{maxWait:10000,timeout:30000});
}
