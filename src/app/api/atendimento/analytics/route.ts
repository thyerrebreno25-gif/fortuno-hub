import {expandClientIds} from "@/modules/clients/groups";
import {activeMailbox} from "@/modules/atendimento/mailbox-archive";
import {canUseEmailAdministration} from "@/modules/atendimento/email-administration";
import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getServiceCenterMember,getServiceCenterPermission,SERVICE_CENTER_MANAGER_ROLES} from "@/modules/atendimento/auth";
import {emailChannel} from "@/modules/atendimento/email-channel";
import {operationClientTeam} from "@/modules/operations/teams";
import {analyticsPeriod,brazilDay,shiftDay} from "@/modules/operations/analytics";
import {buildEmailDashboard,type DashboardKind} from "@/modules/atendimento/email-dashboard-model";
import type {Prisma} from "@/generated/prisma/client";
export async function GET(request:Request){
 const member=await getServiceCenterMember();if(!member||member.active===false)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const permission=await getServiceCenterPermission(member.organizationId,member.role);if(!canUseEmailAdministration(member.role,permission)||!permission.canView||!(permission.canManage||SERVICE_CENTER_MANAGER_ROLES.has(member.role)))return NextResponse.json({error:"Painel restrito à gestão."},{status:403});
 try{
  const params=new URL(request.url).searchParams,today=brazilDay(),from=params.get("from")||shiftDay(today,-29),to=params.get("to")||today,period=analyticsPeriod(from,to);
  const scope=params.get("scope")||"FINANCIAL",status=params.get("status")||"ALL";if(!["FINANCIAL","ALL"].includes(scope)||!["ALL","OPEN","WAITING","RESOLVED"].includes(status))return NextResponse.json({error:"Filtro inválido."},{status:400});
  const [rawClients,members]=await Promise.all([prisma.client.findMany({where:{organizationId:member.organizationId},select:{id:true,name:true,notionSquad:true,serviceSquad:true}}),prisma.organizationMember.findMany({where:{organizationId:member.organizationId,role:{not:"CLIENT"}},select:{user:{select:{id:true,name:true,email:true}}}})]);
  const clients=rawClients.map(c=>({...c,team:operationClientTeam(c)})),users=members.map(m=>m.user),clientId=params.get("clientId"),assignedToId=params.get("assignedToId"),team=params.get("team");
  const selectedClientIds=clientId&&clientId!=="NONE"?expandClientIds([clientId]):null;
  if(selectedClientIds&&!clients.some(c=>selectedClientIds.includes(c.id))||assignedToId&&assignedToId!=="NONE"&&!users.some(u=>u.id===assignedToId))return NextResponse.json({error:"Cliente ou colaborador não disponível nesta organização."},{status:403});
  const AND:Prisma.ServiceTicketWhereInput[]=[{history:{none:{type:"MAILBOX_TRASHED"}}}];
  if(team){const ids=clients.filter(c=>(c.team||"Sem equipe")===team).map(c=>c.id);AND.push(team==="Sem equipe"?{OR:[{clientId:null},{clientId:{in:ids}}]}:{clientId:{in:ids}});}
  if(status==="OPEN")AND.push({status:{in:["NEW","IN_PROGRESS","WAITING_CUSTOMER","WAITING_INTERNAL"]}});
  if(status==="WAITING")AND.push({status:{in:["WAITING_CUSTOMER","WAITING_INTERNAL"]}});
  if(status==="RESOLVED")AND.push({status:"RESOLVED"});
  const where:Prisma.ServiceTicketWhereInput={organizationId:member.organizationId,...emailChannel,mergedIntoId:null,AND,...(clientId?{clientId:clientId==="NONE"?null:selectedClientIds?.length===1?selectedClientIds[0]:{in:selectedClientIds||[]}}:{}),...(assignedToId?{assignedToId:assignedToId==="NONE"?null:assignedToId}:{}),...(scope==="FINANCIAL"?{clientId:selectedClientIds?selectedClientIds.length===1?selectedClientIds[0]:{in:selectedClientIds}:{not:null},routingArea:{in:["ACCOUNTS_PAYABLE","ACCOUNTS_RECEIVABLE"]},isSpam:false,status:{not:"SPAM"}}:{})};
  if(scope==="FINANCIAL"&&clientId==="NONE")AND.push({id:{in:[]}});
  const inPeriod={gte:period.start,lt:period.end},group=(filter:Prisma.ServiceTicketWhereInput)=>prisma.serviceTicket.groupBy({by:["clientId","assignedToId"],where:{...where,AND:[...AND,filter]},_count:{_all:true}});
  const kinds:DashboardKind[]=["received","resolved","open","responded","waiting","unanswered","spam"];
  const [received,resolved,open,responded,waiting,unanswered,spam,timeline]=await Promise.all([
   group({receivedAt:inPeriod}),
   group({OR:[{resolvedAt:inPeriod},{history:{some:{type:"STATUS_CHANGED",createdAt:inPeriod,metadata:{path:["status"],equals:"RESOLVED"}}}}]}),
   group({AND:[activeMailbox],isSpam:false,status:{in:["NEW","IN_PROGRESS","WAITING_CUSTOMER","WAITING_INTERNAL"]}}),
   group({isSpam:false,messages:{some:{direction:"OUTBOUND",receivedAt:inPeriod}}}),
   group({AND:[activeMailbox],isSpam:false,status:{in:["WAITING_CUSTOMER","WAITING_INTERNAL"]}}),
   group({AND:[activeMailbox],isSpam:false,status:{in:["NEW","IN_PROGRESS","WAITING_CUSTOMER","WAITING_INTERNAL"]},messages:{none:{direction:"OUTBOUND"}}}),
   group({receivedAt:inPeriod,OR:[{isSpam:true},{status:"SPAM"}]}),
   prisma.serviceTicket.groupBy({by:["receivedAt"],where:{...where,receivedAt:inPeriod},_count:{_all:true}})
  ]);
  if(timeline.length>100000)return NextResponse.json({error:"Reduza o período para consultar todos os registros."},{status:422});
  const counts=Object.fromEntries(kinds.map((kind,i)=>[kind,[received,resolved,open,responded,waiting,unanswered,spam][i]])) as Parameters<typeof buildEmailDashboard>[0];
  const days=new Map(Array.from({length:period.days},(_,i)=>[shiftDay(from,i),{day:shiftDay(from,i),received:0}]));
  for(const row of timeline){const point=days.get(brazilDay(row.receivedAt));if(point)point.received+=row._count._all;}
  return NextResponse.json({...buildEmailDashboard(counts,clients,users),from,to,scope,generatedAt:new Date().toISOString(),daily:[...days.values()],options:{teams:[...new Set(clients.map(c=>c.team||"Sem equipe"))].sort(),operators:users.map(u=>({value:u.id,label:u.name||u.email}))}},{headers:{"Cache-Control":"private, no-store"}});
 }catch{return NextResponse.json({error:"Não foi possível consultar o painel. Confira o período (até 366 dias) e tente novamente."},{status:400});}
}
