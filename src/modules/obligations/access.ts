import 'server-only';
import {prisma} from '@/lib/prisma';
import {getOperationMember} from '@/modules/operations/auth';
import type {Prisma} from '@/generated/prisma/client';
export class ObligationError extends Error{constructor(message:string,public status=400){super(message);}}
export type ObligationMember=Omit<NonNullable<Awaited<ReturnType<typeof getOperationMember>>>,"canManage">&{canManage?:boolean};
export async function obligationClientScope(member:ObligationMember):Promise<Prisma.ClientWhereInput>{
 if(['MASTER','ADMIN'].includes(member.role))return {organizationId:member.organizationId};
 const members=member.role==='MANAGER'?await prisma.organizationMember.findMany({where:{organizationId:member.organizationId,active:true,OR:[{userId:member.userId},{teamLeader:{userId:member.userId}}]},select:{userId:true}}):[{userId:member.userId}];
 const ids=members.map(row=>row.userId);
 const assigned=await prisma.$queryRaw<Array<{clientId:string}>>`SELECT DISTINCT "clientId" FROM "HubObligationTemplate" WHERE "organizationId"=${member.organizationId} AND data->>'responsibleId'=ANY(${ids}::text[]) UNION SELECT DISTINCT "clientId" FROM "HubObligation" WHERE "organizationId"=${member.organizationId} AND "responsibleId"=ANY(${ids}::text[])`;
 return {organizationId:member.organizationId,OR:[{payableResponsibleId:{in:ids}},{receivableResponsibleId:{in:ids}},{operationLeaderId:{in:ids}},{generalResponsibleId:{in:ids}},{id:{in:assigned.map(row=>row.clientId)}}]};
}
export async function requireObligationClient(member:ObligationMember,clientId:string,write=false){
 if(write&&member.canEdit===false)throw new ObligationError('Sem permissão de alteração.',403);
 const client=await prisma.client.findFirst({where:{AND:[await obligationClientScope(member),{id:clientId}]},select:{id:true,name:true,payableResponsibleId:true,operationLeaderId:true,generalResponsibleId:true}});
 if(!client)throw new ObligationError('Cliente não encontrado ou fora da sua carteira.',404);return client;
}
