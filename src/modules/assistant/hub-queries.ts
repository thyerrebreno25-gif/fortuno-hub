import {dailyMeetingTypes} from "@/modules/meetings/daily-model";
import {currentWhatsAppAccount,accountMessageWhere} from "@/modules/whatsapp/account-scope";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { getRolePermissions, type ModuleCode } from "@/modules/permissions/permissions";
import { assistantClientAccessWhere, hasOrganizationClientScope, findAssistantClient, type AssistantMember } from "./auth";
import { ASSISTANT_AREAS, type HubArea } from "./capabilities";
import { internalText } from "./internal-plan";
import { mailboxScope } from "@/modules/atendimento/mailbox-scope";
import { obligationTrackingMonth } from "@/modules/obligations/model";
const LIMIT=30;
export const HUB_AREA_MODULE:Record<HubArea,ModuleCode>={tasks:"OPERATIONS",email:"SERVICE_CENTER",whatsapp:"WHATSAPP",obligations:"OBLIGATIONS",onboarding:"ONBOARDING",audit:"AUDIT",people:"COLLABORATORS",calendar:"CALENDAR",imports:"IMPORTS",notices:"NOTICES",mapping:"OPERATIONAL_MAPPING",history:"HISTORY",connections:"SETTINGS",reports:"REPORTS",daily:"DAILY_ACTIVITIES",campaigns:"CAMPAIGNS",support:"SUPPORT"};
export async function requireAssistantModule(member:AssistantMember,module:ModuleCode){
 if(!(await getRolePermissions(member.organizationId,member.role))[module].canView)throw new Error("Seu perfil não tem acesso a esta área do Hub.");
}
function range(start?:string,end?:string){
 if(!start&&!end)return undefined;
 if(!start||!end||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end))throw new Error("Período inválido.");
 const from=new Date(start+"T00:00:00-03:00"),to=new Date(end+"T23:59:59.999-03:00");
 if(!Number.isFinite(+from)||!Number.isFinite(+to)||new Date(start+"T12:00Z").toISOString().slice(0,10)!==start||new Date(end+"T12:00Z").toISOString().slice(0,10)!==end)throw new Error("Período inválido.");
 if(!Number.isFinite(+from)||!Number.isFinite(+to)||from>to||+to-+from>367*86400000)throw new Error("Use um período válido de até 366 dias.");
 return {gte:from,lte:to};
}
export async function queryHub(member:AssistantMember,input:{area:HubArea;clientId?:string;query?:string;start?:string;end?:string}){
 const moduleCode=HUB_AREA_MODULE[input.area];
 if(!moduleCode)throw new Error("Área não reconhecida.");
 await requireAssistantModule(member,moduleCode);
 if(input.clientId&&!await findAssistantClient(member,input.clientId))throw new Error("Cliente não encontrado ou fora do seu acesso.");
 const date=range(input.start,input.end),org=member.organizationId,text=internalText(input.query||"");
 const clientScope:Prisma.ClientWhereInput={organizationId:org,active:true,...assistantClientAccessWhere(member)};
 const clientFilter=input.clientId?{clientId:input.clientId}:{client:clientScope};
 let ownUsers=hasOrganizationClientScope(member)?undefined:[member.userId,...(member.isTeamLeader?member.teamMemberUserIds:[])];
    const personal=/\b(?:minhas?|meus?)\b/.test(text);
    if(personal)ownUsers=/\bminha (?:equipe|squad|time)\b/.test(text)&&member.isTeamLeader?[member.userId,...member.teamMemberUserIds]:[member.userId];
 const open=/\b(?:abert[oa]s?|pendentes?|faltantes?|faltando|atrasad[oa]s?|impedid[oa]s?)\b/.test(text);
 if(["tasks","people"].includes(input.area)){
  const candidates=await prisma.organizationMember.findMany({where:{organizationId:org,active:true,role:{not:"CLIENT"},...(ownUsers?{userId:{in:ownUsers}}:{})},select:{userId:true,user:{select:{name:true}}},take:200});
  const named=candidates.filter(m=>{const name=internalText(m.user.name||"");return name&&(text.includes(name)||new RegExp("(?:do|da|de|para|colaborador|colaboradora) "+name.split(" ")[0]+"\\b").test(text));});
  if(named.length>1)throw new Error("Há mais de um colaborador com esse nome. Informe o nome completo.");
  if(named.length===1)ownUsers=[named[0].userId];
 }
 let items:unknown[]=[],summary:unknown,notice="",total:number|undefined;
 const groupTotal=(rows:Array<{_count:unknown}>)=>rows.reduce((sum,row)=>sum+(typeof row._count==="number"?row._count:Number((row._count as {_all?:number})._all||0)),0);
 if(input.area==="tasks"){
  const where:Prisma.OperationActivityWhereInput={organizationId:org,deletedAt:null,...clientFilter,
   ...(date?{scheduledDate:date}:{}),
   ...(ownUsers?{responsibleId:{in:ownUsers}}:{}),
   ...(/\bimpedid/.test(text)?{status:"BLOCKED"}:/\b(?:realizadas|concluidas|finalizadas)\b/.test(text)?{status:"COMPLETED"}:open?{status:{in:/\bsem impedimento/.test(text)?["OPEN","IN_PROGRESS","PAUSED"]:["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]}}:{}),
   ...(/\batrasad/.test(text)?{dueAt:{lt:new Date()}}:{})};
  [items,summary]=await Promise.all([prisma.operationActivity.findMany({where,orderBy:[{dueAt:"asc"},{id:"asc"}],take:LIMIT,select:{id:true,title:true,status:true,dueAt:true,blockedReason:true,client:{select:{name:true}},responsible:{select:{name:true}},timeEntries:{select:{seconds:true,startedAt:true,endedAt:true}}}}),prisma.operationActivity.groupBy({by:["status"],where,_count:true})]);
  total=groupTotal(summary as Array<{_count:number}>);
  notice="Tempo apontado não mede sozinho a carga prevista. O filtro de período usa a programação da atividade; impedimentos não equivalem a conclusões.";
 }else if(input.area==="email"||input.area==="whatsapp"){
  const email=input.area==="email";
  const wa=email?null:await currentWhatsAppAccount(org);
  const where:Prisma.ServiceTicketWhereInput=email?mailboxScope({organizationId:org,userId:member.userId,canManage:hasOrganizationClientScope(member),view:/\b(?:resolvidos|concluidos|finalizados)\b/.test(text)?"RESOLVED":"GENERAL",...(input.clientId?{clientId:input.clientId}:{})}):{...wa!.where,mergedIntoId:null,isSpam:false};
  where.AND=[...(Array.isArray(where.AND)?where.AND:where.AND?[where.AND]:[]),clientFilter,...(ownUsers?[{OR:[{assignedToId:{in:ownUsers}},{client:clientScope}]}]:[])];
  if(date)where.OR=[{receivedAt:date},{resolvedAt:date}];
  if(personal&&ownUsers)where.assignedToId={in:ownUsers};
  if(open)where.status={in:["NEW","IN_PROGRESS","WAITING_CUSTOMER","WAITING_INTERNAL"]};
  if(/\b(?:resolvidos|concluidos|finalizados)\b/.test(text))where.status="RESOLVED";
  [items,summary]=await Promise.all([prisma.serviceTicket.findMany({where,orderBy:{lastMessageAt:"desc"},take:LIMIT,select:{id:true,subject:true,status:true,routingArea:true,receivedAt:true,resolvedAt:true,lastMessageAt:true,client:{select:{name:true}},assignedTo:{select:{name:true}},messages:{orderBy:{receivedAt:"desc"},take:2,where:{direction:{in:["INBOUND","OUTBOUND"]},...(!email?accountMessageWhere(wa!.connection):{})},select:{textBody:true,receivedAt:true,direction:true}}}}),prisma.serviceTicket.groupBy({by:["status"],where,_count:true})]);
  total=groupTotal(summary as Array<{_count:number}>);
  notice="Histórico limitado às duas últimas mensagens públicas por ticket; notas internas, HTML e anexos não são copiados. Quando há período, entram tickets recebidos ou resolvidos nele. A consulta não marca mensagens como lidas.";
 }else if(input.area==="obligations"){
  const month=input.start?.slice(0,7)||obligationTrackingMonth();
  const {readObligations}=await import("@/modules/obligations/server");
  const view=await readObligations({...member,role:member.role as "MASTER",canEdit:false,canManage:false},month);
  const rows=view.clients.filter(c=>(!input.clientId||c.id===input.clientId)).flatMap(c=>c.items.filter(i=>i.template.active).map(i=>({client:c.name,title:i.template.title,status:i.status,dueDate:i.dueDate,documents:i.documents.length,reason:i.reason})));
  const kinds=[...text.matchAll(/\b(das|fgts|inss|irrf|pis|cofins|irpj|csll|iss|icms|vt|va|folha)\b/g)].map(m=>m[1]);
  const filtered=rows.filter(i=>(!open||["PENDING","REVIEW"].includes(i.status))&&(!kinds.length||kinds.some(k=>internalText(i.title).includes(k))));
  items=filtered.slice(0,LIMIT);total=filtered.length;
  summary={month,byStatus:Object.fromEntries([...new Set(filtered.map(i=>i.status))].map(status=>[status,filtered.filter(i=>i.status===status).length]))};
  notice="Contabilização desde janeiro de 2027. Documento não registrado no módulo não prova ausência no e-mail/WhatsApp. Sem mês informado, usa-se "+month+".";
 }else if(input.area==="onboarding"){
  const where:Prisma.OnboardingWhereInput={organizationId:org,...clientFilter,...(ownUsers?{OR:[{responsibleId:{in:ownUsers}},{createdById:member.userId},{tasks:{some:{responsibleId:{in:ownUsers}}}}]}:{}),...(open?{status:{notIn:["COMPLETED","CANCELLED"]}}:{})};
  [items,total]=await Promise.all([prisma.onboarding.findMany({where,take:LIMIT,orderBy:{updatedAt:"desc"},select:{id:true,companyName:true,status:true,risk:true,expectedEndDate:true,client:{select:{name:true}},tasks:{orderBy:{position:"asc"},take:30,select:{title:true,categoryName:true,status:true,responsible:{select:{name:true}},blockedReason:true}},}}),prisma.onboarding.count({where})]);
 }else if(input.area==="audit"){
  const where:Prisma.AuditWhereInput={organizationId:org,...clientFilter,...(date?{createdAt:date}:{}),...(ownUsers?{supervisorId:{in:ownUsers}}:{})};
  [items,total]=await Promise.all([prisma.audit.findMany({where,take:LIMIT,orderBy:{createdAt:"desc"},select:{id:true,status:true,referenceLabel:true,healthScore:true,createdAt:true,client:{select:{name:true}},findings:{take:20,where:{status:{in:["IDENTIFIED","SENT","IN_PROGRESS"]}},select:{title:true,status:true}}}}),prisma.audit.count({where})]);notice="Auditorias registradas no Hub; não executa uma nova auditoria financeira.";
 }else if(input.area==="people"){
  if(input.clientId&&/\b(?:funcionarios|empregados)\b/.test(text)){
   items=await prisma.employee.findMany({where:{clientId:input.clientId,active:true},take:LIMIT,orderBy:{name:"asc"},select:{name:true,role:true,section:true,active:true}});
   total=await prisma.employee.count({where:{clientId:input.clientId,active:true}});notice="Funcionários do cadastro do cliente, sem CPF ou dados bancários.";
  }else{
  const members=await prisma.organizationMember.findMany({where:{organizationId:org,active:true,role:{not:"CLIENT"},...(ownUsers?{userId:{in:ownUsers}}:{})},take:100,select:{userId:true,role:true,user:{select:{name:true}}}});
  const ids=members.map(m=>m.userId);
  const counts=await prisma.operationActivity.groupBy({by:["responsibleId","status"],where:{organizationId:org,deletedAt:null,...clientFilter,responsibleId:{in:ids},...(date?{scheduledDate:date}:{})},_count:true});
  const times=await prisma.operationTimeEntry.groupBy({by:["userId"],where:{userId:{in:ids},activity:{organizationId:org,...clientFilter},...(date?{startedAt:date}:{})},_sum:{seconds:true}});
  items=members.slice(0,LIMIT).map(m=>({name:m.user.name,role:m.role,activities:counts.filter(c=>c.responsibleId===m.userId).map(c=>({status:c.status,count:c._count})),recordedSeconds:times.find(t=>t.userId===m.userId)?._sum.seconds||0}));total=members.length;notice="Carga observada: quantidade por status e tempo registrado, sem inferir capacidade livre ou desempenho apenas por entregas. Cronômetros ainda em execução e atividades sem estimativa podem tornar o tempo parcial.";
  }
 }else if(input.area==="calendar"){
  const where:Prisma.TeamCalendarEventWhereInput={organizationId:org,userId:member.userId,status:"ACTIVE",startsAt:date||{gte:new Date()}};
  [items,total]=await Promise.all([prisma.teamCalendarEvent.findMany({where,take:LIMIT,orderBy:{startsAt:"asc"},select:{title:true,startsAt:true,endsAt:true,location:true,googleSyncStatus:true}}),prisma.teamCalendarEvent.count({where})]);notice="Agenda pessoal do usuário autenticado; compromissos sem vínculo de cliente não são atribuídos automaticamente a uma empresa.";
 }else if(input.area==="imports"){
  const where:Prisma.ImportJobWhereInput={organizationId:org,...clientFilter,...(date?{createdAt:date}:{}),...(ownUsers?{userId:{in:ownUsers}}:{})};
  [items,total]=await Promise.all([prisma.importJob.findMany({where,take:LIMIT,orderBy:{createdAt:"desc"},select:{originalName:true,module:true,status:true,createdAt:true,client:{select:{name:true}},expectedTotal:true,parsedTotal:true,difference:true}}),prisma.importJob.count({where})]);
 }else if(input.area==="notices"){
  const where:Prisma.NoticeWhereInput={organizationId:org,closedAt:null,AND:[{OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},{recipients:{some:{memberId:member.id,...(open?{completedAt:null}:{})}}}]};
  [items,total]=await Promise.all([prisma.notice.findMany({where,take:LIMIT,orderBy:{createdAt:"desc"},select:{title:true,body:true,priority:true,dueAt:true}}),prisma.notice.count({where})]);notice="Somente avisos dos quais você é destinatário.";
 }else if(input.area==="mapping"){
  const where:Prisma.OperationalMappingWhereInput={organizationId:org,...clientFilter};
  [items,total]=await Promise.all([prisma.operationalMapping.findMany({where,take:LIMIT,orderBy:{updatedAt:"desc"},select:{title:true,objective:true,status:true,owner:true,updatedAt:true}}),prisma.operationalMapping.count({where})]);
 }else if(input.area==="history"){
  const where:Prisma.AuditLogWhereInput={userId:member.userId,...(input.clientId?{entity:"Client",entityId:input.clientId}:{}),...(date?{createdAt:date}:{})};
  [items,total]=await Promise.all([prisma.auditLog.findMany({where,take:LIMIT,orderBy:{createdAt:"desc"},select:{action:true,entity:true,createdAt:true}}),prisma.auditLog.count({where})]);notice="Ações do próprio usuário, sem conteúdo de credenciais ou alterações brutas.";
 }else if(input.area==="daily"){
  const where:Prisma.MeetingActionItemWhereInput={meeting:{organizationId:org,deletedAt:null,status:{not:"CANCELLED"},type:{in:dailyMeetingTypes}},...(ownUsers?{responsibleId:{in:ownUsers}}:{}),...(open?{completedAt:null}:{}),...(date?{dueAt:date}:{})};
  [items,total]=await Promise.all([prisma.meetingActionItem.findMany({where,take:LIMIT,orderBy:{dueAt:"asc"},select:{title:true,dueAt:true,completedAt:true,responsible:{select:{name:true}},meeting:{select:{title:true}}}}),prisma.meetingActionItem.count({where})]);
  notice="Ações de Daily por prazo e responsável. Sem vínculo explícito de cliente; a escolha de empresa não atribui estas ações a ela.";
 }else if(input.area==="support"){
  const where:Prisma.SupportTicketWhereInput={organizationId:org,...(!["MASTER","ADMIN"].includes(member.role)?{userId:member.userId}:{}),...(date?{createdAt:date}:{}),...(open?{status:"OPEN"}:{})};
  [items,total]=await Promise.all([prisma.supportTicket.findMany({where,take:LIMIT,orderBy:{updatedAt:"desc"},select:{subject:true,status:true,priority:true,createdAt:true,updatedAt:true}}),prisma.supportTicket.count({where})]);
  notice="Chamados técnicos de suporte; não são tickets financeiros de e-mail nem atendimentos de WhatsApp.";
 }else if(input.area==="campaigns"){
  items=await prisma.$queryRaw<unknown[]>`SELECT title,label,"startsAt","endsAt",published FROM "HubLoginCampaign" WHERE "organizationId"=${org} ORDER BY "startsAt" DESC LIMIT 30`;
  notice="Campanhas personalizadas registradas, limitadas às 30 últimas. O calendário padrão mensal continua separado; confira a arte vigente na tela de Campanhas.";
 }else if(input.area==="reports"){
  await requireAssistantModule(member,"MANAGEMENT");
  if(!["MASTER","ADMIN"].includes(member.role))throw new Error("O histórico de disparos da gestão é restrito à administração.");
  const start=input.start||new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit"}).format(new Date()).slice(0,7)+"-01",end=input.end||"2100-12-31";
  items=await prisma.$queryRaw<unknown[]>`SELECT * FROM (
   SELECT day,status,"sentAt",'Gestão 08h' AS tipo,NULL::text AS team FROM "OperatorReportDelivery" WHERE "organizationId"=${org}
   UNION ALL SELECT day,status,"sentAt",'Gestão 13h' AS tipo,NULL::text AS team FROM "OperatorServiceReportDelivery" WHERE "organizationId"=${org}
   UNION ALL SELECT day,status,"sentAt",'Squad 13h' AS tipo,team::text FROM "OperatorTeamReportDelivery" WHERE "organizationId"=${org}
  ) deliveries WHERE day>=${start} AND day<=${end} ORDER BY day DESC,tipo LIMIT 30`;
  notice="Histórico de tentativas e confirmações, até 30 registros. Somente SENT comprova envio confirmado. Não gera imagem nem dispara relatórios pela consulta.";
 }else if(input.area==="connections"){
  if(!["MASTER","ADMIN"].includes(member.role))throw new Error("O panorama de conexões é restrito à administração.");
  const [gmail,ca,whats]=await Promise.all([
   prisma.emailConnection.findMany({where:{organizationId:org},take:LIMIT,select:{email:true,active:true,lastSyncAt:true}}),
   prisma.contaAzulConnection.findMany({where:{organizationId:org,...(input.clientId?{clientId:input.clientId}:{})},take:LIMIT,select:{status:true,active:true,lastSyncAt:true,client:{select:{name:true}}}}),
   prisma.whatsAppConnection.findMany({where:{organizationId:org},take:LIMIT,select:{status:true,lastWebhookAt:true,lastCheckedAt:true,updatedAt:true}})
  ]);items=[...gmail.map(row=>({service:"Gmail",...row})),...ca.map(row=>({service:"Conta Azul",...row})),...whats.map(row=>({service:"WhatsApp",...row}))];notice="Estado cadastrado das conexões, limitado por serviço; não executa testes nem prova entrega. Consulte o monitor em Configurações para incidentes e relatórios.";
 }
 return {area:input.area,title:ASSISTANT_AREAS.find(a=>a.live===input.area)?.title,queriedAt:new Date().toISOString(),period:date?{start:input.start,end:input.end}:null,total,summary,items,limited:total===undefined||total>items.length,notice,href:ASSISTANT_AREAS.find(a=>a.live===input.area)?.path};
}
