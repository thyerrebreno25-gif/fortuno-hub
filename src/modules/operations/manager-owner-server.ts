import "server-only";
import type {Prisma} from "@/generated/prisma/client";
import {clientManager,type ManagerClient} from "./manager-owner";
export const managerClientFields={id:true,active:true,notionSquad:true,serviceSquad:true,operationLeaderId:true,payableResponsibleId:true,receivableResponsibleId:true,generalResponsibleId:true} as const;
export async function defaultClientManager(db:Pick<Prisma.TransactionClient,"client"|"organizationMember">,organizationId:string,client:ManagerClient){
 const [clients,members]=await Promise.all([
  db.client.findMany({where:{organizationId,active:true},select:managerClientFields}),
  db.organizationMember.findMany({where:{organizationId,role:{not:"CLIENT"}},select:{id:true,userId:true,role:true,isTeamLeader:true,teamLeaderId:true}}),
 ]);
 return clientManager(client,clients,members).id;
}
