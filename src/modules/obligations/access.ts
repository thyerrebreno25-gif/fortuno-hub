import 'server-only';
import {prisma} from '@/lib/prisma';
import {getOperationMember} from '@/modules/operations/auth';
import type {Prisma} from '@/generated/prisma/client';
export class ObligationError extends Error{constructor(message:string,public status=400){super(message);}}
export type ObligationMember=Omit<NonNullable<Awaited<ReturnType<typeof getOperationMember>>>,"canManage">&{canManage?:boolean};
export type ObligationViewScope='MINE'|'SQUAD'|'ALL';
export const defaultObligationView=(member:ObligationMember):ObligationViewScope=>['MASTER','ADMIN'].includes(member.role)?'ALL':member.role==='MANAGER'?'SQUAD':'MINE';
export async function obligationClientScope(member:ObligationMember,view?:ObligationViewScope):Promise<Prisma.ClientWhereInput>{
 if(view==='ALL')return {organizationId:member.organizationId};
 if(!view&&['MASTER','ADMIN'].includes(member.role))return {organizationId:member.organizationId};
 const team=view==='SQUAD'||(!view&&member.role==='MANAGER');
 let leaderId:string|null=null;
 if(team&&member.role!=='MANAGER'){const own=await prisma.organizationMember.findFirst({where:{organizationId:member.organizationId,userId:member.userId,active:true},select:{id:true,teamLeaderId:true,isTeamLeader:true}});leaderId=own?.isTeamLeader?own.id:own?.teamLeaderId||null;}
 const members=team?await prisma.organizationMember.findMany({where:{organizationId:member.organizationId,active:true,OR:leaderId?[{id:leaderId},{teamLeaderId:leaderId},{userId:member.userId}]:[{userId:member.userId},{teamLeader:{userId:member.userId}}]},select:{userId:true}}):[{userId:member.userId}];
 const ids=members.map(row=>row.userId);
 const assigned=await prisma.$queryRaw<Array<{clientId:string}>>`SELECT DISTINCT "clientId" FROM "HubObligationTemplate" WHERE "organizationId"=${member.organizationId} AND data->>'responsibleId'=ANY(${ids}::text[]) UNION SELECT DISTINCT "clientId" FROM "HubObligation" WHERE "organizationId"=${member.organizationId} AND "responsibleId"=ANY(${ids}::text[])`;
 return {organizationId:member.organizationId,OR:[{payableResponsibleId:{in:ids}},{receivableResponsibleId:{in:ids}},{operationLeaderId:{in:ids}},{generalResponsibleId:{in:ids}},{id:{in:assigned.map(row=>row.clientId)}}]};
}
export async function requireObligationClient(member:ObligationMember,clientId:string,write=false){
 if(write&&member.canEdit===false)throw new ObligationError('Sem permissão de alteração.',403);
 const client=await prisma.client.findFirst({where:{AND:[await obligationClientScope(member),{id:clientId}]},select:{id:true,name:true,payableResponsibleId:true,operationLeaderId:true,generalResponsibleId:true}});
 if(!client)throw new ObligationError('Cliente não encontrado ou fora da sua carteira.',404);return client;
}
