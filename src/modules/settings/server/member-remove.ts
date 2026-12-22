import "server-only";
import {prisma} from "@/lib/prisma";
import {lockMemberWork,requireHandoffActor,transferMemberWork,MemberHandoffError,type SettingsMember} from "./member-handoff";
import type {MemberHandoffInput} from "../member-handoff-model";
export async function removeMemberAccess(current:SettingsMember,id:string,handoff?:MemberHandoffInput){
 if(id===current.id)throw new MemberHandoffError("Você não pode remover o próprio acesso.");
 return prisma.$transaction(async tx=>{
  await lockMemberWork(tx,current);await requireHandoffActor(tx,current);
  await tx.$queryRaw`SELECT id FROM "OrganizationMember" WHERE "organizationId"=${current.organizationId} AND id=${id} FOR UPDATE`;
  const target=await tx.organizationMember.findFirst({where:{id,organizationId:current.organizationId},select:{id:true,userId:true,active:true,role:true,user:{select:{name:true,email:true}}}});
  if(!target)throw new MemberHandoffError("Usuário não encontrado na organização.",404);
  if(target.role==="MASTER")throw new MemberHandoffError("O usuário Master não pode ser removido.");
  if(target.active&&target.role==="ADMIN"&&!await tx.organizationMember.count({where:{organizationId:current.organizationId,active:true,role:{in:["MASTER","ADMIN"]},id:{not:id}}}))throw new MemberHandoffError("Mantenha ao menos um administrador ativo.",409);
  const transfer=await transferMemberWork(tx,current,target.userId,handoff);
  await tx.organizationMember.delete({where:{id}});
  await tx.auditLog.create({data:{userId:current.userId,action:"ORGANIZATION_MEMBER_REMOVED",entity:"OrganizationMember",entityId:id,beforeData:{name:target.user.name,email:target.user.email,role:target.role},afterData:{sourceUserId:target.userId,replacementUserId:handoff?.replacementUserId??null}}});
  return {message:"Acesso removido da organização. Histórico preservado.",transfer};
 },{maxWait:10000,timeout:30000});
}
