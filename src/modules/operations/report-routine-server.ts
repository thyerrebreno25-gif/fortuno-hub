import "server-only";
import type {Prisma} from "@/generated/prisma/client";
import {fortnightAuditOwner} from "./report-routine";
import {OperationTimerError} from "./timer-server";
export async function defaultReportOwner(db:Pick<Prisma.TransactionClient,"operationClientProcess"|"organizationMember">,organizationId:string,clientId:string){
 const routines=await db.operationClientProcess.findMany({where:{clientId,active:true,client:{organizationId}},include:{process:{select:{name:true}}}});
 let owner:string|null;try{owner=fortnightAuditOwner(routines,clientId);}catch(error){throw new OperationTimerError((error as Error).message,409);}
 if(!owner)return null;
 return await db.organizationMember.findFirst({where:{organizationId,userId:owner,role:{not:"CLIENT"}},select:{userId:true}})?owner:null;
}
