import "server-only";
import {prisma} from "@/lib/prisma";
import type {getSettingsMember} from "./settings-auth";
import {SETTINGS_ADMIN_ROLES} from "./settings-auth";
import {lockMemberWork,transferMemberWork} from "./member-handoff";
import type {MemberHandoffInput} from "../member-handoff-model";
export class MemberStatusError extends Error{constructor(message:string,readonly status:number){super(message);}}
type Member=NonNullable<Awaited<ReturnType<typeof getSettingsMember>>>;
export async function setMemberActive(current:Member,id:string,active:boolean,expectedActive:boolean,handoff?:MemberHandoffInput){
 if(!SETTINGS_ADMIN_ROLES.has(current.role))throw new MemberStatusError("Sem permissão para alterar o acesso de colaboradores.",403);
 if(id===current.id)throw new MemberStatusError("Você não pode alterar o próprio acesso.",400);
 return prisma.$transaction(async tx=>{
  await lockMemberWork(tx,current);
  await tx.$queryRaw`SELECT id FROM "OrganizationMember" WHERE "organizationId"=${current.organizationId} AND (id=${id} OR id=${current.id}) ORDER BY id FOR UPDATE`;
  const actor=await tx.organizationMember.findFirst({where:{id:current.id,organizationId:current.organizationId,active:true},select:{role:true}});
  if(!actor||!SETTINGS_ADMIN_ROLES.has(actor.role))throw new MemberStatusError("Seu acesso mudou. Entre novamente para continuar.",403);
  const target=await tx.organizationMember.findFirst({where:{id,organizationId:current.organizationId},select:{id:true,userId:true,active:true,role:true}});
  if(!target)throw new MemberStatusError("Colaborador não encontrado nesta organização.",404);
  if(target.role==="MASTER")throw new MemberStatusError("O acesso Master não pode ser inativado nesta tela.",400);
  if(target.active!==expectedActive)throw new MemberStatusError("O acesso deste colaborador mudou. Atualize a lista.",409);
  if(target.active===active)return {active,changed:false};
  if(!active&&target.role==="ADMIN"&&!await tx.organizationMember.count({where:{organizationId:current.organizationId,active:true,role:{in:["MASTER","ADMIN"]},id:{not:id}}}))throw new MemberStatusError("Mantenha ao menos um administrador ativo.",409);
  const transfer=!active?await transferMemberWork(tx,current,target.userId,handoff):null;
  const result=await tx.organizationMember.updateMany({where:{id,organizationId:current.organizationId,active:expectedActive},data:{active}});
  if(result.count!==1)throw new MemberStatusError("O acesso mudou durante a atualização. Reabra a lista.",409);
  await tx.auditLog.create({data:{userId:current.userId,action:active?"ORGANIZATION_MEMBER_ACTIVATED":"ORGANIZATION_MEMBER_DEACTIVATED",entity:"OrganizationMember",entityId:id,beforeData:{active:target.active},afterData:{active,organizationId:current.organizationId}}});
  return {active,changed:true,...(transfer?{transfer}:{})};
 },{maxWait:10000,timeout:30000});
}
