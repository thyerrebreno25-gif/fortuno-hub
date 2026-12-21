import {after,NextResponse} from "next/server";
import {getAuditMember,canSuperviseAudit,isAuditAdministrator} from "@/modules/audit/auth";
import {prisma} from "@/lib/prisma";
import {auditBatchClients,requireBatchPermission} from "@/modules/audit/server/batch-access";
import {createAuditBatch,listAuditBatches} from "@/modules/audit/server/batch-store";
import {runAuditBatchWorker} from "@/modules/audit/server/batch-worker";
import {auditBatchError,auditPrivateHeaders} from "@/modules/audit/server/batch-api";
import {operationClientTeam,operationTeamOptions} from "@/modules/operations/teams";
export const maxDuration=300;
export async function GET(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember()),batches=await listAuditBatches(member);
 if(new URL(request.url).searchParams.get("context")!=="1")return NextResponse.json({batches},{headers:auditPrivateHeaders});
 const clients=await auditBatchClients(member),members=await prisma.organizationMember.findMany({where:{organizationId:member.organizationId},select:{userId:true,role:true,isTeamLeader:true,user:{select:{name:true,email:true}}}}),owners=new Set(clients.flatMap(c=>[c.operationLeaderId,c.payableResponsibleId,c.receivableResponsibleId,c.generalResponsibleId]));
 return NextResponse.json({batches,currentUserId:member.userId,canTest:member.role==="MASTER",canReset:member.role==="MASTER",teams:operationTeamOptions(clients.map(operationClientTeam)),clients:clients.map(c=>({id:c.id,name:c.name,document:c.document,team:operationClientTeam(c),owners:[c.operationLeaderId,c.payableResponsibleId,c.receivableResponsibleId,c.generalResponsibleId].filter(Boolean),connected:Boolean(c.contaAzulConnection?.active&&c.contaAzulConnection.status==="CONNECTED")})),reviewers:members.filter(m=>canSuperviseAudit(m.role,m.isTeamLeader)&&(isAuditAdministrator(member.role)||m.userId===member.userId)).map(m=>({id:m.userId,name:m.user.name||m.user.email})),owners:members.filter(m=>owners.has(m.userId)).map(m=>({id:m.userId,name:m.user.name||m.user.email}))},{headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
export async function POST(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember(),"create"),body=await request.json(),batch=await createAuditBatch(member,body);
 after(async()=>{await runAuditBatchWorker({batchId:batch.id,organizationId:member.organizationId});});
 return NextResponse.json({batch},{status:201,headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
