import {prisma} from "@/lib/prisma";
import {canSuperviseAudit,isAuditAdministrator} from "../auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {operationClientTeam,canonicalTeam} from "@/modules/operations/teams";
import type {BatchMember,BatchRow} from "../batch-model";
export async function requireBatchPermission(member:BatchMember|null,write:false|"create"|"edit"=false){
 if(!member)throw Object.assign(Error("Sessão inválida."),{status:401});
 if(!canSuperviseAudit(member.role,member.isTeamLeader))throw Object.assign(Error("Somente gestores podem acessar auditorias em lote."),{status:403});
 const permissions=await getRolePermissions(member.organizationId,member.role);if(!permissions.AUDIT.canView||write==="create"&&!permissions.AUDIT.canCreate||write==="edit"&&!permissions.AUDIT.canEdit)throw Object.assign(Error("Sem permissão para auditorias em lote."),{status:403});
 return member;
}
export async function auditBatchClients(member:BatchMember,team:string|null=null,ownerId:string|null=null){
 const ids=[member.userId,...(member.teamMembers||[]).map(m=>m.userId)];
 const clients=await prisma.client.findMany({where:{organizationId:member.organizationId,active:true,...(!isAuditAdministrator(member.role)?{OR:[{operationLeaderId:member.userId},{payableResponsibleId:{in:ids}},{receivableResponsibleId:{in:ids}},{generalResponsibleId:{in:ids}}]}:{})},select:{id:true,name:true,document:true,organizationId:true,operationLeaderId:true,payableResponsibleId:true,receivableResponsibleId:true,generalResponsibleId:true,notionSquad:true,serviceSquad:true,contaAzulConnection:{select:{id:true,externalTenantId:true,metadata:true,active:true,status:true}}},orderBy:{name:"asc"}});
 return clients.filter(c=>(!team||operationClientTeam(c)===canonicalTeam(team))&&(!ownerId||[c.operationLeaderId,c.payableResponsibleId,c.receivableResponsibleId,c.generalResponsibleId].includes(ownerId)));
}
export function canReviewBatch(member:BatchMember,batch:BatchRow){return member.organizationId===batch.organizationId&&(isAuditAdministrator(member.role)||batch.reviewerId===member.userId);}
export async function getAccessibleBatch(member:BatchMember,id:string){
 const [batch]=await prisma.$queryRaw<BatchRow[]>`SELECT * FROM "AuditBatch" WHERE id=${id} AND "organizationId"=${member.organizationId}`;
 if(!batch||!canReviewBatch(member,batch))throw Object.assign(Error("Lote não encontrado ou fora da sua carteira."),{status:404});
 if(!isAuditAdministrator(member.role)){const permitted=new Set((await auditBatchClients(member)).map(c=>c.id)),items=await prisma.$queryRaw<Array<{clientId:string}>>`SELECT "clientId" FROM "AuditBatchItem" WHERE "batchId"=${id}`;if(items.some(i=>!permitted.has(i.clientId)))throw Object.assign(Error("A carteira deste lote mudou. Solicite revisão de acesso ao administrador."),{status:403});}
 return batch;
}
