import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
import {getAuditMember,canSuperviseAudit,isAuditAdministrator} from "@/modules/audit/auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {fortnightAudit} from "@/modules/operations/report-routine";
import {routineScheduleLabel} from "@/modules/operations/routine-schedule";
import {operationClientTeam} from "@/modules/operations/teams";
import {auditBatchPortfolioFields,auditProgrammingId,reportRecordCount,type PortfolioAudit} from "@/modules/audit/portfolio-model";
const person={select:{id:true,name:true,email:true}} as const;
const auditSelect={id:true,clientId:true,status:true,createdAt:true,completedAt:true,periodStart:true,periodEnd:true,summary:true,supervisor:person,
 findings:{select:{id:true,severity:true,status:true,ruleCode:true,operator:person,dueAt:true,sentAt:true,completedAt:true,validatedAt:true}}} satisfies Prisma.AuditSelect;
const iso=(value:Date|null)=>value?.toISOString()||null;
export async function GET(request:Request){
 const member=await getAuditMember();if(!member||member.role==="CLIENT")return NextResponse.json({error:"Sessão inválida."},{status:401});
 const permissions=await getRolePermissions(member.organizationId,member.role);if(!permissions.AUDIT.canView)return NextResponse.json({error:"Sem acesso à Auditoria."},{status:403});
 if(!canSuperviseAudit(member.role,member.isTeamLeader))return NextResponse.json({canSupervise:false},{headers:{"Cache-Control":"private, no-store"}});
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const month=new URL(request.url).searchParams.get("month")||today.slice(0,7);
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return NextResponse.json({error:"Informe um mês válido."},{status:400});
 const year=Number(month.slice(0,4)),m=Number(month.slice(5)),start=new Date(`${month}-01T00:00:00-03:00`),end=new Date(Date.UTC(year,m,1,3)),historyStart=new Date(Date.UTC(year,m-3,1,3));
 const org=member.organizationId,administrator=isAuditAdministrator(member.role),scope:Prisma.AuditWhereInput={organizationId:org,...(!administrator?{supervisorId:member.userId}:{})};
 try{
  const [clients,allRoutines,history]=await Promise.all([
   prisma.client.findMany({where:{organizationId:org,active:true},orderBy:{name:"asc"},select:{id:true,name:true,document:true,notionSquad:true,serviceSquad:true,operationLeaderId:true,payableResponsibleId:true,receivableResponsibleId:true,contaAzulConnection:{select:{active:true,status:true}},audits:{where:scope,orderBy:[{createdAt:"desc"},{id:"desc"}],take:1,select:auditSelect}}}),
   prisma.operationClientProcess.findMany({where:{active:true,client:{organizationId:org,active:true},process:{active:true,name:{contains:"auditor",mode:"insensitive"}}},select:{id:true,clientId:true,processId:true,recurrenceType:true,recurrenceData:true,process:{select:{name:true}},responsible:person}}),
   prisma.audit.findMany({where:{...scope,OR:[{createdAt:{gte:historyStart,lt:end}},{status:{not:"COMPLETED"}}]},orderBy:[{createdAt:"desc"},{id:"desc"}],select:auditSelect}),
  ]);
  const routines=allRoutines.filter(fortnightAudit),clientIds=clients.map(c=>c.id),routineIds=routines.map(r=>r.id),processIds=[...new Set(routines.map(r=>r.processId))];
  const activities=routineIds.length?await prisma.operationActivity.findMany({where:{organizationId:org,clientId:{in:clientIds},deletedAt:null,status:{not:"DISREGARDED"},AND:[{OR:[{clientProcessId:{in:routineIds}},{clientProcessId:null,processId:{in:processIds}}]},{OR:[{scheduledDate:{gte:historyStart,lt:end}},{scheduledDate:null,dueAt:{gte:historyStart,lt:end}}]}]},orderBy:[{scheduledDate:"asc"},{id:"asc"}],select:{id:true,clientId:true,scheduledDate:true,dueAt:true,status:true,responsible:person}}):[];
  const mappedClients=clients.map(c=>({id:c.id,name:c.name,document:c.document,team:operationClientTeam(c),leaderId:c.operationLeaderId,connected:Boolean(c.contaAzulConnection?.active&&c.contaAzulConnection.status==="CONNECTED"),routines:routines.filter(r=>r.clientId===c.id).map(r=>({id:r.id,label:routineScheduleLabel(r.recurrenceType,r.recurrenceData),responsible:r.responsible?{id:r.responsible.id,name:r.responsible.name||r.responsible.email}:null})),occurrences:activities.filter(a=>a.clientId===c.id).map(a=>({id:a.id,scheduledDay:a.scheduledDate?.toISOString().slice(0,10)||new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(a.dueAt!),dueAt:iso(a.dueAt),status:a.status,responsible:a.responsible?{id:a.responsible.id,name:a.responsible.name||a.responsible.email}:null}))}));
  const unique=new Map([...history,...clients.flatMap(c=>c.audits)].map(a=>[a.id,a]));
  const batchIds=[...new Set([...unique.values()].flatMap(a=>{const id=auditBatchPortfolioFields(a.summary,a.status).batchId;return id?[id]:[];}))];
  const batchDates=batchIds.length?await prisma.$queryRaw<Array<{id:string;createdAt:Date}>>`SELECT id,"createdAt" FROM "AuditBatch" WHERE "organizationId"=${org} AND id=ANY(${batchIds}::text[])`:[];
  const batchCreated=new Map(batchDates.map(b=>[b.id,b.createdAt.toISOString()]));
  const audits:PortfolioAudit[]=[...unique.values()].map(a=>({...auditBatchPortfolioFields(a.summary,a.status),batchCreatedAt:batchCreated.get(auditBatchPortfolioFields(a.summary,a.status).batchId||"")||null,id:a.id,clientId:a.clientId,status:a.status,createdAt:a.createdAt.toISOString(),completedAt:iso(a.completedAt),periodStart:iso(a.periodStart),periodEnd:iso(a.periodEnd),supervisor:{id:a.supervisor.id,name:a.supervisor.name||a.supervisor.email},recordCount:reportRecordCount(a.summary),activityId:auditProgrammingId(a.summary),source:a.summary&&typeof a.summary==="object"&&!Array.isArray(a.summary)?String(a.summary.source||""):"",findings:a.findings.map(f=>({...f,operator:f.operator?{id:f.operator.id,name:f.operator.name||f.operator.email}:null,dueAt:iso(f.dueAt),sentAt:iso(f.sentAt),completedAt:iso(f.completedAt),validatedAt:iso(f.validatedAt)}))}));
  const ownTeams=[...new Set(mappedClients.filter(c=>c.leaderId===member.userId||c.routines.some(r=>r.responsible?.id===member.userId)).map(c=>c.team).filter((t):t is string=>Boolean(t)))];
  return NextResponse.json({canSupervise:true,restricted:!administrator,userId:member.userId,organizationId:org,defaultTeam:ownTeams.length===1?ownTeams[0]:"ALL",month,today,clients:mappedClients,audits,periodStart:start.toISOString(),periodEnd:end.toISOString()},{headers:{"Cache-Control":"private, no-store"}});
 }catch{return NextResponse.json({error:"Não foi possível carregar a carteira de auditoria. Tente atualizar a tela."},{status:503});}
}
