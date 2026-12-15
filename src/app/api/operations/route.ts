import {expandClientIds} from "@/modules/clients/groups";
import {activityFilterValues} from "@/modules/operations/activity-filter-values";
import {parseActivityStatuses} from "@/modules/operations/activity-status-filter";
import {reportRoutine} from "@/modules/operations/report-routine";
import {defaultReportOwner} from "@/modules/operations/report-routine-server";
import {managerRoutine,clientManager} from "@/modules/operations/manager-owner";
import {defaultClientManager,managerClientFields} from "@/modules/operations/manager-owner-server";
import {routineClientStates} from "@/modules/operations/routine-client-state";
import {overdueActivityDates} from "@/modules/operations/activity-deadline";
import { operationTeamCatalog } from "@/modules/operations/team-catalog";
import { operationClientTeam, canonicalTeam, activityTeamWhere } from "@/modules/operations/teams";
import { responsibleForProcess } from "@/modules/operations/responsible";
import type {Prisma,OperationPriority,ClientCluster} from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getOperationMember } from "@/modules/operations/auth";
import { activityInclude, createEvent } from "@/modules/operations/activity";

function parseDateStart(value:string){
 const [year,month,day]=value.split("-").map(Number);
 return new Date(Date.UTC(year,month-1,day,0,0,0,0));
}

function parseNextDateStart(value:string){
 const [year,month,day]=value.split("-").map(Number);
 return new Date(Date.UTC(year,month-1,day+1,0,0,0,0));
}

export async function GET(request:Request){
 const member=await getOperationMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const u=new URL(request.url);const where:Prisma.OperationActivityWhereInput={organizationId:member.organizationId,deletedAt:null};
 const from=u.searchParams.get("from"),to=u.searchParams.get("to"),pendingPrevious=u.searchParams.get("pendingPrevious")==="1";
 let clientsFilter,requestedResponsible,processesFilter,teamsFilter,prioritiesFilter,clustersFilter;
 try{clientsFilter=activityFilterValues(u.searchParams,"clientId");requestedResponsible=activityFilterValues(u.searchParams,"responsibleId");processesFilter=activityFilterValues(u.searchParams,"processId");teamsFilter=activityFilterValues(u.searchParams,"team");prioritiesFilter=activityFilterValues(u.searchParams,"priority") as OperationPriority[];clustersFilter=activityFilterValues(u.searchParams,"cluster") as ClientCluster[];}catch{return NextResponse.json({error:"Selecione filtros válidos para as atividades."},{status:400});}
 let statuses;try{statuses=parseActivityStatuses(u.searchParams);}catch{return NextResponse.json({error:"Selecione status válidos para as atividades."},{status:400});}
 const catalog=await operationTeamCatalog(member.organizationId);
 const responsibleId=member.role==="OPERATOR"?member.userId:requestedResponsible.length===1?requestedResponsible[0]:requestedResponsible.length?{in:requestedResponsible}:undefined;
 if(pendingPrevious){Object.assign(where,overdueActivityDates());where.status={in:statuses.length?statuses.filter(status=>["OPEN","IN_PROGRESS","PAUSED","BLOCKED"].includes(status)):["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]};}
 else {if(from||to)where.scheduledDate={...(from?{gte:parseDateStart(from)}:{}),...(to?{lt:parseNextDateStart(to)}:{})};if(statuses.length)where.status={in:statuses};}
 if(clientsFilter.length){const ids=expandClientIds(clientsFilter);where.clientId=ids.length===1?ids[0]:{in:ids};}if(responsibleId)where.responsibleId=responsibleId;if(processesFilter.length)where.processId=processesFilter.length===1?processesFilter[0]:{in:processesFilter};if(teamsFilter.length)where.AND=[teamsFilter.length===1?activityTeamWhere(teamsFilter[0],catalog.values):{OR:teamsFilter.map(team=>activityTeamWhere(team,catalog.values))}];if(prioritiesFilter.length)where.priority={in:prioritiesFilter};if(clustersFilter.length)where.clientCluster={in:clustersFilter};
 const states=["MASTER","ADMIN","MANAGER"].includes(member.role)?await routineClientStates(member.organizationId):[];
 const [activities,clients,processes,members,configurations,overdueCount,routineClients]=await Promise.all([
  prisma.operationActivity.findMany({where,orderBy:[{priority:"desc"},{subjectToFine:"desc"},{dueAt:"asc"},{createdAt:"desc"}],include:activityInclude,take:1501}),
  prisma.client.findMany({where:{organizationId:member.organizationId,active:true},orderBy:{name:"asc"},select:{id:true,name:true,operationalEmail:true,cluster:true,operationLeaderId:true}}),
  prisma.operationProcess.findMany({where:{organizationId:member.organizationId,active:true},orderBy:{name:"asc"},include:{checklistTemplates:{orderBy:{position:"asc"}}}}),
  prisma.organizationMember.findMany({where:{organizationId:member.organizationId,role:{not:"CLIENT"}},include:{user:{select:{id:true,name:true,email:true}}},orderBy:{createdAt:"asc"}}),
  ["MASTER","ADMIN","MANAGER"].includes(member.role)?prisma.operationClientProcess.findMany({where:{client:{organizationId:member.organizationId},active:true},include:{client:{select:{id:true,name:true,cluster:true}},process:{select:{id:true,name:true}},responsible:{select:{id:true,name:true,email:true}}},orderBy:{updatedAt:"desc"}}):Promise.resolve([]),
  prisma.operationActivity.count({where:{organizationId:member.organizationId,deletedAt:null,...overdueActivityDates(),status:{in:["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]},...(responsibleId?{responsibleId}:{})}}),
  ["MASTER","ADMIN","MANAGER"].includes(member.role)?prisma.client.findMany({where:{organizationId:member.organizationId},orderBy:{name:"asc"},select:{...managerClientFields,name:true,cluster:true}}):Promise.resolve([]),
 ]);
 return NextResponse.json({truncated:activities.length>1500,activities:activities.slice(0,1500).map(row=>({...row,team:canonicalTeam(row.team)||operationClientTeam(row.client)})),clients,routineClients:routineClients.map(c=>({...c,team:operationClientTeam(c),managerId:clientManager(c,routineClients,members).id,...states.find(state=>state.clientId===c.id)})),processes,teams:catalog.options,members:members.map(m=>m.user),configurations:configurations.map(row=>({...row,team:canonicalTeam(row.team)})),overdueCount,preferenceScope:member.organizationId+":"+member.userId,currentUserId:member.userId,currentRole:member.role,canEdit:member.canEdit,canManage:["MASTER","ADMIN","MANAGER"].includes(member.role),canDelete:["MASTER","ADMIN","MANAGER"].includes(member.role)});
}

export async function POST(request:Request){const member=await getOperationMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});if(member.canEdit===false)return NextResponse.json({error:"Sem permissão para criar atividades."},{status:403});const body=await request.json() as {clientId?:string;processId?:string;responsibleId?:string;team?:string;scheduledDate?:string;title?:string;description?:string;dueAt?:string;legalDate?:string;competence?:string;subjectToFine?:boolean;priority?:OperationPriority};if(body.responsibleId&&!await prisma.organizationMember.findFirst({where:{organizationId:member.organizationId,userId:String(body.responsibleId),role:{not:"CLIENT"}},select:{userId:true}}))return NextResponse.json({error:"Responsável não encontrado nesta organização."},{status:400});if(!body.clientId||!body.processId)return NextResponse.json({error:"Cliente e processo são obrigatórios."},{status:400});const [process,client]=await Promise.all([prisma.operationProcess.findFirst({where:{id:body.processId,organizationId:member.organizationId},include:{checklistTemplates:{orderBy:{position:"asc"}}}}),prisma.client.findFirst({where:{id:body.clientId,organizationId:member.organizationId}})]);if(!process||!client)return NextResponse.json({error:"Cliente ou processo não encontrado."},{status:404});const team=canonicalTeam(typeof body.team==="string"?body.team:null);if(team&&!(await operationTeamCatalog(member.organizationId)).options.includes(team))return NextResponse.json({error:"Selecione uma equipe da lista."},{status:400});const activity=await prisma.operationActivity.create({data:{organizationId:member.organizationId,clientId:client.id,processId:process.id,responsibleId:body.responsibleId||(reportRoutine(process.name)?await defaultReportOwner(prisma,member.organizationId,client.id):managerRoutine(process.name)?await defaultClientManager(prisma,member.organizationId,client):responsibleForProcess(client,process)),team:team||operationClientTeam(client),scheduledDate:body.scheduledDate?new Date(`${body.scheduledDate}T12:00:00.000Z`):null,title:body.title?.trim()||process.name,department:process.department,description:body.description?.trim()||process.description,dueAt:body.dueAt?new Date(body.dueAt):null,legalDate:body.legalDate?new Date(body.legalDate):null,competence:body.competence||null,subjectToFine:typeof body.subjectToFine==='boolean'?body.subjectToFine:process.subjectToFine,priority:body.priority||process.defaultPriority,clientCluster:client.cluster,checklistItems:{create:process.checklistTemplates.map(i=>({templateId:i.id,title:i.title,description:i.description,mandatory:i.mandatory,requiresComment:i.requiresComment,requiresAttachment:i.requiresAttachment,allowedFileTypes:i.allowedFileTypes,allowDisregard:i.allowDisregard,position:i.position}))}},include:activityInclude});await createEvent(activity.id,member.userId,"CREATED",`Atividade criada por ${member.user.name||member.user.email}.`);return NextResponse.json({activity},{status:201});}
