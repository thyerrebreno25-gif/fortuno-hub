import "server-only";
import {createHash} from "node:crypto";
import type {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {transferableStatuses} from "@/modules/operations/transfer-model";
import {SETTINGS_ADMIN_ROLES,type getSettingsMember} from "./settings-auth";
import {hasMemberWork,type MemberHandoffInput,type MemberHandoffPreview} from "../member-handoff-model";
export class MemberHandoffError extends Error{constructor(message:string,readonly status=400){super(message);}}
export type SettingsMember=NonNullable<Awaited<ReturnType<typeof getSettingsMember>>>;
type Db=Pick<Prisma.TransactionClient,"organizationMember"|"user"|"client"|"operationClientProcess"|"operationActivity"|"operationTimeEntry">;
const clientFields=["payableResponsibleId","receivableResponsibleId","generalResponsibleId"] as const;
const activityScope=(organizationId:string,userId:string)=>({organizationId,responsibleId:userId,deletedAt:null,status:{in:[...transferableStatuses]}});
export async function requireHandoffActor(db:Pick<Db,"organizationMember">,current:SettingsMember){
 if(!SETTINGS_ADMIN_ROLES.has(current.role))throw new MemberHandoffError("Sem permissão para transferir carteiras.",403);
 const actor=await db.organizationMember.findFirst({where:{id:current.id,organizationId:current.organizationId,active:true},select:{role:true}});
 if(!actor||!SETTINGS_ADMIN_ROLES.has(actor.role))throw new MemberHandoffError("Seu acesso mudou. Entre novamente para continuar.",403);
}
export async function lockMemberWork(tx:Prisma.TransactionClient,current:SettingsMember){
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operations-reset-"+current.organizationId}))`;
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"member-access-"+current.organizationId}))`;
}
async function snapshot(db:Db,organizationId:string,sourceUserId:string){
 const [member,activities,routines,clients]=await Promise.all([
  db.organizationMember.findFirst({where:{organizationId,userId:sourceUserId},select:{id:true,active:true}}),
  db.operationActivity.findMany({where:activityScope(organizationId,sourceUserId),select:{id:true,updatedAt:true,status:true},orderBy:{id:"asc"}}),
  db.operationClientProcess.findMany({where:{client:{organizationId},responsibleId:sourceUserId},select:{id:true,updatedAt:true},orderBy:{id:"asc"}}),
  db.client.findMany({where:{organizationId,OR:clientFields.map(field=>({[field]:sourceUserId}))},select:{id:true,name:true,updatedAt:true,payableResponsibleId:true,receivableResponsibleId:true,generalResponsibleId:true},orderBy:{id:"asc"}}),
 ]);
 if(!member&&!activities.length&&!routines.length&&!clients.length)throw new MemberHandoffError("Colaborador sem vínculos disponíveis nesta organização.",404);
 const source=await db.user.findUnique({where:{id:sourceUserId},select:{id:true,name:true}});
 if(!source)throw new MemberHandoffError("Colaborador de origem não encontrado.",404);
 const timers=activities.length?await db.operationTimeEntry.findMany({where:{activityId:{in:activities.map(a=>a.id)},endedAt:null},select:{id:true,activityId:true,startedAt:true},orderBy:{id:"asc"}}):[];
 const version=createHash("sha256").update(JSON.stringify({organizationId,sourceUserId,member,activities,routines,clients})).digest("hex");
 const preview:MemberHandoffPreview={source:{id:source.id,name:source.name||"Colaborador",removed:!member},version,counts:{activities:activities.length,routines:routines.length,clients:clients.length,payable:clients.filter(c=>c.payableResponsibleId===sourceUserId).length,receivable:clients.filter(c=>c.receivableResponsibleId===sourceUserId).length,general:clients.filter(c=>c.generalResponsibleId===sourceUserId).length,runningTimers:timers.length},clients:clients.map(c=>({id:c.id,name:c.name,payable:c.payableResponsibleId===sourceUserId,receivable:c.receivableResponsibleId===sourceUserId,general:c.generalResponsibleId===sourceUserId}))};
 return {preview,activities,routines,clients,timers};
}
export async function memberHandoffOptions(current:SettingsMember,sourceUserId?:string){
 await requireHandoffActor(prisma,current);
 const org=current.organizationId;
 const [sources,members,reading]=await Promise.all([
  prisma.user.findMany({where:{OR:[{memberships:{some:{organizationId:org,role:{not:"CLIENT"}}}},{operationActivities:{some:{organizationId:org,deletedAt:null,status:{in:[...transferableStatuses]}}}},{operationClientProcesses:{some:{client:{organizationId:org}}}},{payableClients:{some:{organizationId:org}}},{receivableClients:{some:{organizationId:org}}},{generalServiceClients:{some:{organizationId:org}}}]},select:{id:true,name:true,memberships:{where:{organizationId:org},select:{active:true}}},orderBy:{name:"asc"}}),
  prisma.organizationMember.findMany({where:{organizationId:org,active:true,role:{not:"CLIENT"}},select:{role:true,user:{select:{id:true,name:true}}},orderBy:{user:{name:"asc"}}}),
  sourceUserId?snapshot(prisma,org,sourceUserId):null,
 ]);
 const permitted=new Set<string>();for(const role of new Set(members.map(m=>m.role))){const p=(await getRolePermissions(org,role)).OPERATIONS;if(p.canView&&p.canEdit)permitted.add(role);}
 return {sources:sources.map(u=>({id:u.id,name:u.name||"Colaborador",removed:!u.memberships.length,active:u.memberships[0]?.active??false})),replacements:members.filter(m=>permitted.has(m.role)&&m.user.id!==sourceUserId).map(m=>({id:m.user.id,name:m.user.name||"Colaborador"})),preview:reading?.preview??null};
}
// Caller holds the organization operation/access locks. All ownership changes share
// the same transaction as deactivation/removal, including timers and history.
export async function transferMemberWork(tx:Prisma.TransactionClient,current:SettingsMember,sourceUserId:string,input?:MemberHandoffInput){
 const work=await snapshot(tx,current.organizationId,sourceUserId),{preview}=work;
 if(!input){if(hasMemberWork(preview.counts))throw new MemberHandoffError("Escolha o novo responsável pelas atividades, rotinas e clientes antes de retirar o acesso.",409);return null;}
 if(input.replacementUserId===sourceUserId)throw new MemberHandoffError("Escolha outro colaborador para receber a carteira.");
 if(input.version!==preview.version)throw new MemberHandoffError("As atividades ou a carteira mudaram. Atualize a conferência antes de transferir.",409);
 await tx.$queryRaw`SELECT id FROM "OrganizationMember" WHERE "organizationId"=${current.organizationId} AND "userId"=${input.replacementUserId} FOR UPDATE`;
 const destination=await tx.organizationMember.findFirst({where:{organizationId:current.organizationId,userId:input.replacementUserId,active:true,role:{not:"CLIENT"}},select:{role:true,user:{select:{id:true,name:true}}}});
 if(!destination)throw new MemberHandoffError("Selecione um colaborador ativo desta organização.");
 const permissions=(await getRolePermissions(current.organizationId,destination.role)).OPERATIONS;
 if(!permissions.canView||!permissions.canEdit)throw new MemberHandoffError("O novo responsável precisa de acesso à Gestão de tarefas.");
 const ids=work.activities.map(a=>a.id),now=new Date();let pausedTimers=0;
 for(const timer of work.timers){const result=await tx.operationTimeEntry.updateMany({where:{id:timer.id,endedAt:null},data:{endedAt:now,seconds:Math.max(0,Math.floor((+now-+timer.startedAt)/1000))}});pausedTimers+=result.count;}
 if(ids.length){
  const result=await tx.operationActivity.updateMany({where:{...activityScope(current.organizationId,sourceUserId),id:{in:ids}},data:{responsibleId:input.replacementUserId}});
  if(result.count!==ids.length)throw new MemberHandoffError("As atividades mudaram durante a transferência. Atualize a conferência.",409);
  await tx.operationActivity.updateMany({where:{organizationId:current.organizationId,id:{in:ids},status:"IN_PROGRESS"},data:{status:"PAUSED"}});
  for(let offset=0;offset<ids.length;offset+=500)await tx.operationEvent.createMany({data:ids.slice(offset,offset+500).map(activityId=>({activityId,userId:current.userId,type:"ASSIGNED" as const,message:`Carteira transferida de ${preview.source.name} para ${destination.user.name||"novo responsável"}. Tempos anteriores e impedimentos preservados.`,metadata:{action:"MEMBER_HANDOFF",fromResponsibleId:sourceUserId,toResponsibleId:input.replacementUserId}}))});
 }
 if(work.routines.length){const result=await tx.operationClientProcess.updateMany({where:{client:{organizationId:current.organizationId},responsibleId:sourceUserId,id:{in:work.routines.map(r=>r.id)}},data:{responsibleId:input.replacementUserId}});if(result.count!==work.routines.length)throw new MemberHandoffError("As rotinas mudaram durante a transferência.",409);}
 for(const field of clientFields){const clients=work.clients.filter(c=>c[field]===sourceUserId);if(!clients.length)continue;const result=await tx.client.updateMany({where:{organizationId:current.organizationId,id:{in:clients.map(c=>c.id)},[field]:sourceUserId},data:{[field]:input.replacementUserId}});if(result.count!==clients.length)throw new MemberHandoffError("A carteira de clientes mudou durante a transferência.",409);}
 const remaining=await snapshot(tx,current.organizationId,sourceUserId).catch(error=>{if(error instanceof MemberHandoffError&&error.status===404)return null;throw error;});
 if(remaining&&hasMemberWork(remaining.preview.counts))throw new MemberHandoffError("Surgiram novos vínculos durante a transferência. Atualize a conferência.",409);
 await tx.auditLog.create({data:{userId:current.userId,action:"MEMBER_PORTFOLIO_TRANSFERRED",entity:"User",entityId:sourceUserId,beforeData:{sourceUserId,counts:preview.counts},afterData:{replacementUserId:input.replacementUserId,counts:preview.counts,pausedTimers}}});
 return {counts:preview.counts,pausedTimers,replacementName:destination.user.name||"Colaborador"};
}
export async function handoffMemberWork(current:SettingsMember,sourceUserId:string,input:MemberHandoffInput){
 return prisma.$transaction(async tx=>{await lockMemberWork(tx,current);await requireHandoffActor(tx,current);return transferMemberWork(tx,current,sourceUserId,input);},{maxWait:10000,timeout:30000});
}
