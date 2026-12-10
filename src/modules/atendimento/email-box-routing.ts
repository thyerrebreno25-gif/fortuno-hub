import {prisma} from '@/lib/prisma';
import {emailBoxOwner} from './email-boxes';
export const emailRoutingClientSelect={id:true,serviceSquad:true,payableResponsibleId:true,receivableResponsibleId:true,operationLeaderId:true,generalResponsibleId:true} as const;
export async function emailBoxAssignee(organizationId:string,client:Parameters<typeof emailBoxOwner>[0],area:string|null|undefined){
 const owner=emailBoxOwner(client,area);if(!owner)return null;
 return await prisma.organizationMember.findFirst({where:{organizationId,userId:owner,active:true,role:{not:'CLIENT'}},select:{userId:true}})?owner:null;
}
