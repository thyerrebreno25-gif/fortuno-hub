import {HUB_QUERY_FILTERS} from "./filter-catalog";
import {overdueActivityDates,operationToday} from "@/modules/operations/activity-deadline";
import {dailyMeetingTypes} from "@/modules/meetings/daily-model";
import {currentWhatsAppAccount,accountMessageWhere} from "@/modules/whatsapp/account-scope";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { getRolePermissions, type ModuleCode } from "@/modules/permissions/permissions";
import { assistantClientAccessWhere, hasOrganizationClientScope, findAssistantClient, type AssistantMember } from "./auth";
import { ASSISTANT_AREAS, HUB_AREA_MODULE, type HubArea } from "./capabilities";
import { internalText } from "./internal-plan";
import { mailboxScope,mailboxViews } from "@/modules/atendimento/mailbox-scope";
import { obligationTrackingMonth } from "@/modules/obligations/model";
const LIMIT=20;
export {HUB_AREA_MODULE} from "./capabilities";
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
export async function queryHub(member:AssistantMember,input:{area:HubArea;clientId?:string;query?:string;start?:string;end?:string;searchTerm?:string;recordId?:string;status?:string;offset?:number;responsibleName?:string;emailView?:string;emailBox?:string;unidentified?:boolean}){
 const moduleCode=Object.hasOwn(HUB_AREA_MODULE,input.area)?HUB_AREA_MODULE[input.area]:undefined;
 if(!moduleCode)throw new Error("Área não reconhecida.");
 await requireAssistantModule(member,moduleCode);
 if(input.clientId&&!await findAssistantClient(member,input.clientId))throw new Error("Cliente não encontrado ou fora do seu acesso.");
 if(input.status&&!["tasks","email","whatsapp","obligations","meetings","purchase","investments","contracts"].includes(input.area))throw new Error("Esta área interpreta a situação pela pergunta. Deixe status vazio e descreva o recorte desejado.");
 if(input.responsibleName&&!["tasks","people","email","whatsapp"].includes(input.area))throw new Error("Filtro de colaborador não disponível nesta área.");
 const offset=input.offset??0;
 if(!Number.isInteger(offset)||offset<0||offset>3000)throw new Error("Página inválida. Use o próximo índice retornado pela consulta (até 3000).");
 const term=(input.searchTerm||"").trim().slice(0,200),match=term?{contains:term,mode:"insensitive" as const}:undefined;
 const record=input.recordId?{id:input.recordId}:{},page={skip:offset,take:LIMIT};
 const org=member.organizationId,text=internalText(input.query||"");
 const overdueToday=input.area==="tasks"&&/\b(?:atrasad[oa]s?|vencid[oa]s?)\b/.test(text)&&/\bhoje\b/.test(text)&&input.start===operationToday()&&input.end===operationToday()&&!/\b(?:de hoje|programad[oa]s?|agendad[oa]s?|dessas?|desses?|mesmas?)\b/.test(text);
 const start=overdueToday?undefined:input.start,end=overdueToday?undefined:input.end;
 const date=range(start,end);
 const scheduleDate=date?{gte:new Date(start+"T00:00:00.000Z"),lte:new Date(end+"T23:59:59.999Z")}:undefined;
 const clientScope:Prisma.ClientWhereInput={organizationId:org,active:true,...assistantClientAccessWhere(member)};
 const emailUnidentified=input.area==="email"&&(input.unidentified===true||/\bnao identificad[oa]s?\b/.test(text));
 if(emailUnidentified&&input.clientId)throw new Error("Não identificados significa sem cliente; retire client_id desta consulta.");
 if(input.area==="email"&&input.emailView==="UNASSIGNED"&&!hasOrganizationClientScope(member))throw new Error("A fila sem responsável é restrita à gestão.");
 if(input.emailView&&!mailboxViews.includes(input.emailView))throw new Error("Pasta de e-mail inválida.");
 if(input.emailBox&&!["ACCOUNTS_PAYABLE","ACCOUNTS_RECEIVABLE","SUPERVISION"].includes(input.emailBox))throw new Error("Caixa de e-mail inválida.");
 const clientFilter=input.clientId?{clientId:input.clientId}:{client:clientScope};
 let ownUsers=hasOrganizationClientScope(member)?undefined:[member.userId,...(member.isTeamLeader?member.teamMemberUserIds:[])];
    const personal=/\b(?:minhas?|meus?)\b/.test(text);
    if(personal)ownUsers=/\bminha (?:equipe|squad|time)\b/.test(text)&&member.isTeamLeader?[member.userId,...member.teamMemberUserIds]:[member.userId];
 const pendingNegation=/\b(?:nao (?:foram |estao )?concluid[oa]s?|a fazer|por fazer|restantes)\b/.test(text);
 const open=pendingNegation||/\b(?:abert[oa]s?|pendentes?|faltantes?|faltando|atrasad[oa]s?|vencid[oa]s?|impedid[oa]s?)\b/.test(text);
 let responsibleName="";
 if(["tasks","people","email","whatsapp"].includes(input.area)){
  const candidates=await prisma.organizationMember.findMany({where:{organizationId:org,active:true,role:{not:"CLIENT"},...(ownUsers?{userId:{in:ownUsers}}:{})},select:{userId:true,user:{select:{name:true}}},take:200});
  const target=internalText(input.responsibleName||"");
  const exact=target?candidates.filter(m=>internalText(m.user.name||"")===target):[];
  const named=exact.length?exact:candidates.filter(m=>{const name=internalText(m.user.name||"");return target?name===target||name.startsWith(target+" "):name&&(text.includes(name)||new RegExp("(?:do|da|de|para|a|o|colaborador|colaboradora|operador|operadora) "+name.split(" ")[0]+"\\b").test(text));});
  if(target&&!named.length)throw new Error("Colaborador não encontrado dentro do seu acesso. Confirme o nome.");
  if(named.length>1)throw new Error("Há mais de um colaborador com esse nome. Informe o nome completo.");
  if(named.length===1){ownUsers=[named[0].userId];responsibleName=named[0].user.name||"";}
 }
 let items:unknown[]=[],summary:unknown,notice="",total:number|undefined;
 let effectiveStatus=input.status||"";
 const groupTotal=(rows:Array<{_count:unknown}>)=>rows.reduce((sum,row)=>sum+(typeof row._count==="number"?row._count:Number((row._count as {_all?:number})._all||0)),0);
 if(input.area==="clients"){
  const where:Prisma.ClientWhereInput={AND:[clientScope,...(input.clientId?[{id:input.clientId}]:[]),record,...(match?[{OR:[{name:match},{document:match},{serviceAliases:match}]}]:[])]};
  [items,total]=await Promise.all([prisma.client.findMany({where,...page,orderBy:{name:"asc"},select:{id:true,name:true,document:true,notionSquad:true,payableResponsible:{select:{name:true}},receivableResponsible:{select:{name:true}},operationLeader:{select:{name:true}},generalResponsible:{select:{name:true}}}}),prisma.client.count({where})]);
 }else if(input.area==="meetings"){
  const where:Prisma.TeamMeetingWhereInput={organizationId:org,deletedAt:null,...record,...(match?{OR:[{title:match},{agenda:match},{notes:match}]}:{}),...(date?{startsAt:date}:{}),AND:[...(!hasOrganizationClientScope(member)?[{OR:[{createdById:member.userId},{participants:{some:{userId:member.userId}}}]}]:[]),...(personal?[{OR:[{responsibleId:member.userId},{participants:{some:{userId:member.userId}}}]}]:[])]};
  if(input.status){if(!["SCHEDULED","COMPLETED","CANCELLED"].includes(input.status))throw new Error("Situação de reunião inválida.");where.status=input.status;}
  [items,total]=await Promise.all([prisma.teamMeeting.findMany({where,...page,orderBy:[{startsAt:"desc"},{id:"asc"}],select:{id:true,title:true,type:true,startsAt:true,endsAt:true,status:true,agenda:true,...(input.recordId?{notes:true,report:{select:{status:true,content:true}}}:{}),responsible:{select:{name:true}},participants:{take:30,select:{user:{select:{name:true}}}},actions:{take:input.recordId?50:5,orderBy:{dueAt:"asc"},select:{title:true,dueAt:true,completedAt:true,responsible:{select:{name:true}}}}}}),prisma.teamMeeting.count({where})]);
  notice="Reuniões da Central, incluindo participantes e encaminhamentos. Detalhe por record_id inclui notas e resumo salvo da transcrição; não consulta nem altera a agenda pessoal. Sem vínculo explícito de cliente, reuniões não são atribuídas à empresa selecionada.";
 }else if(input.area==="purchase"){
  const where:Prisma.PurchaseInvoiceWhereInput={organizationId:org,...clientFilter,...record,...(date?{issueDate:date}:{}),...(match?{OR:[{number:match},{supplierName:match}]}:{}),...(ownUsers?{createdById:{in:ownUsers}}:{})};
  if(input.status){if(!["PENDING_REVIEW","READY_TO_SEND","SENT","FAILED","IGNORED"].includes(input.status))throw new Error("Situação de nota inválida.");where.status=input.status as never;}
  [items,total]=await Promise.all([prisma.purchaseInvoice.findMany({where,...page,orderBy:[{issueDate:"desc"},{id:"asc"}],select:{id:true,number:true,supplierName:true,status:true,issueDate:true,dueDate:true,totalInvoice:true,client:{select:{name:true}},...(input.recordId?{items:{take:50,select:{description:true,quantity:true,totalValue:true}},installments:{take:50,select:{installmentNumber:true,dueDate:true,amount:true}}}:{})}}),prisma.purchaseInvoice.count({where})]);
  notice="Notas de compra registradas; período por emissão. Não importa XML nem envia lançamentos ao Conta Azul.";
 }else if(input.area==="investments"||input.area==="contracts"){
  const clients=await prisma.client.findMany({where:{AND:[clientScope,...(input.clientId?[{id:input.clientId}]:[])]},select:{id:true,name:true},take:2001});
  if(clients.length>2000)throw new Error("Carteira extensa: informe um cliente para uma consulta completa.");
  const where:Prisma.DocumentImportReviewWhereInput={organizationId:org,clientId:{in:clients.map(c=>c.id)},kind:input.area==="investments"?"INVESTMENT":"CONTRACT",status:{not:"DELETED"},...record,...(match?{fileName:match}:{}),...(date?{createdAt:date}:{}),...(ownUsers?{userId:{in:ownUsers}}:{})};
  if(input.status){if(!["REVIEW","PARTIAL","COMPLETED","FAILED","SENT"].includes(input.status))throw new Error("Situação de revisão inválida.");where.status=input.status;}
  const [rows,count]=await Promise.all([prisma.documentImportReview.findMany({where,...page,orderBy:[{updatedAt:"desc"},{id:"asc"}],select:{id:true,clientId:true,fileName:true,kind:true,status:true,createdAt:true,updatedAt:true,...(input.recordId?{data:true}:{}),deliveries:{take:input.recordId?100:10,select:{status:true,createdAt:true,saleNumber:true,contractNumber:true}}}}),prisma.documentImportReview.count({where})]);
  items=rows.map(row=>{
   const {data:raw,...saved}=row as typeof row&{data?:unknown};
   const data=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
   const details=input.recordId?input.area==="contracts"?Object.fromEntries(["description","buyer","amountCents","totalCents","installments","frequency","firstDueDate","dueDay"].filter(key=>["string","number"].includes(typeof data[key])).map(key=>[key,data[key]])):{periodStart:data.periodStart,periodEnd:data.periodEnd,rows:Array.isArray(data.rows)?data.rows.slice(0,50).map(raw=>{const r=raw&&typeof raw==="object"?raw as Record<string,unknown>:{};return Object.fromEntries(["description","date","amountCents","closingCents"].filter(key=>["string","number"].includes(typeof r[key])).map(key=>[key,r[key]]));}):[]}:undefined;
   return {...saved,client:clients.find(c=>c.id===row.clientId)?.name,...(details?{details}: {})};
  });total=count;
  notice="Revisões e etapas de envio salvas no Hub. Arquivos/prévias ainda não salvos no navegador não estão disponíveis. Nenhum envio financeiro executado.";
 }else if(input.area==="exchange"){
  const where:Prisma.ImportJobWhereInput={organizationId:org,...clientFilter,module:"EXCHANGE",...record,...(match?{originalName:match}:{}),...(date?{createdAt:date}:{}),...(ownUsers?{userId:{in:ownUsers}}:{})};
  [items,total]=await Promise.all([prisma.importJob.findMany({where,...page,orderBy:[{createdAt:"desc"},{id:"asc"}],select:{id:true,originalName:true,status:true,createdAt:true,expectedTotal:true,parsedTotal:true,difference:true,client:{select:{name:true}}}}),prisma.importJob.count({where})]);
  summary={rates:await prisma.exchangeRate.findMany({where:{...(date?{rateDate:date}:{})},take:10,orderBy:{rateDate:"desc"},select:{currency:true,rateDate:true,buyRate:true,sellRate:true,source:true}})};
  notice="Conversões salvas e últimas cotações armazenadas, com data e fonte. Cotação armazenada não é cotação em tempo real; prévias não salvas não são consultáveis.";
 }else if(input.area==="sales"){
  if(!input.clientId||!date)throw new Error("Informe cliente e período para consultar os recebíveis usados na conferência de vendas.");
  const {fetchContaAzulReceivables}=await import("@/modules/sales-reconciliation/server/conta-azul-source");
  const rows=await fetchContaAzulReceivables(input.clientId,input.start!,input.end!);
  const filtered=rows.filter(row=>!term||internalText(JSON.stringify(row)).includes(internalText(term)));
  items=filtered.filter(row=>!input.recordId||row.id===input.recordId).slice(offset,offset+LIMIT);total=input.recordId?filtered.filter(row=>row.id===input.recordId).length:filtered.length;
  notice="Recebíveis consultados no Conta Azul como fonte da conferência. A planilha comparativa da sessão não é persistida; sem ela não se afirma conciliação ou divergência. Consulta não altera recebimentos.";
 }else if(input.area==="management"||input.area==="dashboard"){
  const permissions=await getRolePermissions(org,member.role),sources:HubArea[]=["tasks","email","whatsapp"];
  const allowed=sources.filter(area=>permissions[HUB_AREA_MODULE[area]].canView);
  const results=await Promise.all(allowed.map(area=>queryHub(member,{...input,area,offset:0,recordId:undefined})));
  items=results.map(result=>({area:result.area,title:result.title,total:result.total,summary:result.summary,period:result.period,notice:result.notice}));total=items.length;
  notice="Indicadores consultados nas fontes autorizadas de tarefas e atendimentos. Respeita cliente, período e pergunta; nenhuma preferência visual é alterada. Áreas bloqueadas não entram no resultado. Para esforço/tempo consolidado use get_client_demand com permissão de Relatórios.";
 }else if(input.area==="tasks"){
  const where:Prisma.OperationActivityWhereInput={...record,...(match?{OR:[{title:match},{blockedReason:match},{client:{name:match}}]}:{}),organizationId:org,deletedAt:null,...clientFilter,
   ...(date?{scheduledDate:scheduleDate}:{}),
   ...(ownUsers?{responsibleId:{in:ownUsers}}:{}),
   ...(!pendingNegation&&/\bimpedid/.test(text)?{status:"BLOCKED"}:!pendingNegation&&/\b(?:realizadas|concluidas|finalizadas)\b/.test(text)?{status:"COMPLETED"}:open?{status:{in:/\bsem impedimento/.test(text)?["OPEN","IN_PROGRESS","PAUSED"]:["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]}}:{}),
   ...(/\b(?:atrasad[oa]s?|vencid[oa]s?)\b/.test(text)?{AND:[overdueActivityDates()]}:{})};
  if(input.status){
   if(!["OPEN","IN_PROGRESS","PAUSED","BLOCKED","COMPLETED","DISREGARDED","PENDING","PENDING_UNBLOCKED"].includes(input.status))throw new Error("Situação de tarefa inválida.");
   const pending=["OPEN","IN_PROGRESS","PAUSED","BLOCKED"];
   const allowed=input.status==="PENDING"?pending:input.status==="PENDING_UNBLOCKED"?pending.filter(s=>s!=="BLOCKED"):[input.status];
   if((open&&allowed.every(s=>!pending.includes(s)))||(!pendingNegation&&/\b(?:concluidas|realizadas|finalizadas)\b/.test(text)&&!allowed.includes("COMPLETED")))
    throw new Error("O status informado contradiz a pergunta. Consulte novamente com o mesmo critério de abertas ou concluídas.");
   where.status=allowed.length===1?allowed[0] as never:{in:allowed as never};
  }
  const selected=where.status;
  effectiveStatus=typeof selected==="string"?selected:selected&&typeof selected==="object"&&"in" in selected?((Array.isArray(selected.in)&&selected.in.includes("BLOCKED"))?"PENDING":"PENDING_UNBLOCKED"):"";
  [items,summary]=await Promise.all([prisma.operationActivity.findMany({where,orderBy:[{dueAt:"asc"},{id:"asc"}],...page,select:{id:true,title:true,status:true,dueAt:true,blockedReason:true,client:{select:{name:true}},responsible:{select:{name:true}},timeEntries:{take:input.recordId?100:5,orderBy:{startedAt:"desc"},select:{seconds:true,startedAt:true,endedAt:true}}}}),prisma.operationActivity.groupBy({by:["status"],where,_count:true})]);
  total=groupTotal(summary as Array<{_count:number}>);
  notice="Tempo apontado não mede sozinho a carga prevista. O filtro de período usa a programação da atividade; impedimentos não equivalem a conclusões.";
 }else if(input.area==="email"||input.area==="whatsapp"){
  const email=input.area==="email";
  const wa=email?null:await currentWhatsAppAccount(org);
  const where:Prisma.ServiceTicketWhereInput=email?mailboxScope({organizationId:org,userId:member.userId,canManage:hasOrganizationClientScope(member),view:input.emailView||(/\b(?:resolvidos|concluidos|finalizados)\b/.test(text)?"RESOLVED":"GENERAL"),...(emailUnidentified?{clientId:"UNIDENTIFIED"}:input.clientId?{clientId:input.clientId}:{}),...(input.emailBox?{box:input.emailBox}:{})}):{...wa!.where,mergedIntoId:null,isSpam:false};
  where.AND=[...(Array.isArray(where.AND)?where.AND:where.AND?[where.AND]:[]),...(emailUnidentified?[]:[clientFilter]),...(ownUsers&&!emailUnidentified?[{OR:[{assignedToId:{in:ownUsers}},{client:clientScope}]}]:[])];
  if(input.recordId)where.id=input.recordId;
  if(match)where.AND=[...(where.AND as Prisma.ServiceTicketWhereInput[]),{OR:[{subject:match},{messages:{some:{textBody:match,direction:{in:["INBOUND","OUTBOUND"]},...(!email?accountMessageWhere(wa!.connection):{})}}}]}];
  if(date)where.OR=[{receivedAt:date},{resolvedAt:date}];
  if((personal||responsibleName)&&ownUsers)where.assignedToId={in:ownUsers};
  if(open)where.status={in:["NEW","IN_PROGRESS","WAITING_CUSTOMER","WAITING_INTERNAL"]};
  if(/\b(?:resolvidos|concluidos|finalizados)\b/.test(text))where.status="RESOLVED";
  if(input.status){if(!["NEW","IN_PROGRESS","WAITING_CUSTOMER","WAITING_INTERNAL","RESOLVED","SPAM"].includes(input.status))throw new Error("Situação de atendimento inválida.");where.status=input.status as never;}
  [items,summary]=await Promise.all([prisma.serviceTicket.findMany({where,orderBy:[{lastMessageAt:"desc"},{id:"asc"}],...page,select:{id:true,subject:true,status:true,routingArea:true,receivedAt:true,resolvedAt:true,lastMessageAt:true,client:{select:{name:true}},assignedTo:{select:{name:true}},messages:{orderBy:{receivedAt:"desc"},take:input.recordId?20:2,where:{...(match?{textBody:match}:{}),direction:{in:["INBOUND","OUTBOUND"]},...(!email?accountMessageWhere(wa!.connection):{})},select:{textBody:true,receivedAt:true,direction:true}}}}),prisma.serviceTicket.groupBy({by:["status"],where,_count:true})]);
  total=groupTotal(summary as Array<{_count:number}>);
  notice="Histórico limitado às últimas mensagens públicas por ticket (20 no detalhamento); notas internas, HTML e anexos não são copiados. Quando há período, entram tickets recebidos ou resolvidos nele. A consulta não marca mensagens como lidas.";
 }else if(input.area==="obligations"){
  const month=input.start?.slice(0,7)||obligationTrackingMonth();
  const {readObligations}=await import("@/modules/obligations/server");
  const view=await readObligations({...member,role:member.role as "MASTER",canEdit:false,canManage:false},month);
  const rows=view.clients.filter(c=>(!input.clientId||c.id===input.clientId)).flatMap(c=>c.items.filter(i=>i.template.active).map(i=>({id:i.id,client:c.name,title:i.template.title,status:i.status,dueDate:i.dueDate,documents:i.documents.length,reason:i.reason,responsibleId:i.responsibleId})));
  const kinds=[...text.matchAll(/\b(das|fgts|inss|irrf|pis|cofins|irpj|csll|iss|icms|vt|va|folha)\b/g)].map(m=>m[1]);
  const filtered=rows.filter(i=>(!input.recordId||i.id===input.recordId)&&(!term||internalText(i.client+" "+i.title+" "+i.reason).includes(internalText(term)))&&(!input.status||i.status===input.status)&&(!personal||!ownUsers||ownUsers.includes(i.responsibleId||""))&&(!open||["PENDING","REVIEW"].includes(i.status))&&(!/\b(?:concluidas|realizadas|finalizadas)\b/.test(text)||i.status==="COMPLETED")&&(!/\b(?:recebidas|recebidos|recebida|recebido)\b/.test(text)||i.documents>0)&&(!kinds.length||kinds.some(k=>internalText(i.title).includes(k))));
  items=filtered.slice(offset,offset+LIMIT);total=filtered.length;
  summary={month,byStatus:Object.fromEntries([...new Set(filtered.map(i=>i.status))].map(status=>[status,filtered.filter(i=>i.status===status).length]))};
  notice="Contabilização desde janeiro de 2027. Documento não registrado no módulo não prova ausência no e-mail/WhatsApp. Sem mês informado, usa-se "+month+".";
 }else if(input.area==="onboarding"){
  const where:Prisma.OnboardingWhereInput={...record,...(match?{companyName:match}:{}),organizationId:org,...clientFilter,...(ownUsers?{OR:[{responsibleId:{in:ownUsers}},{createdById:member.userId},{tasks:{some:{responsibleId:{in:ownUsers}}}}]}:{}),...(open?{status:{notIn:["COMPLETED","CANCELLED"]}}:{})};
  [items,total]=await Promise.all([prisma.onboarding.findMany({where,...page,orderBy:{updatedAt:"desc"},select:{id:true,companyName:true,status:true,risk:true,expectedEndDate:true,client:{select:{name:true}},tasks:{orderBy:{position:"asc"},take:30,select:{title:true,categoryName:true,status:true,responsible:{select:{name:true}},blockedReason:true}},}}),prisma.onboarding.count({where})]);
 }else if(input.area==="audit"){
  const where:Prisma.AuditWhereInput={...record,...(match?{referenceLabel:match}:{}),organizationId:org,...clientFilter,...(date?{createdAt:date}:{}),...(ownUsers?{supervisorId:{in:ownUsers}}:{})};
  [items,total]=await Promise.all([prisma.audit.findMany({where,...page,orderBy:{createdAt:"desc"},select:{id:true,status:true,referenceLabel:true,healthScore:true,createdAt:true,client:{select:{name:true}},findings:{take:20,where:{status:{in:["IDENTIFIED","SENT","IN_PROGRESS"]}},select:{title:true,status:true}}}}),prisma.audit.count({where})]);notice="Auditorias registradas no Hub; não executa uma nova auditoria financeira.";
 }else if(input.area==="people"){
  if(input.clientId&&/\b(?:funcionarios|empregados)\b/.test(text)){
   items=await prisma.employee.findMany({where:{clientId:input.clientId,active:true},...page,orderBy:{name:"asc"},select:{name:true,role:true,section:true,active:true}});
   total=await prisma.employee.count({where:{clientId:input.clientId,active:true}});notice="Funcionários do cadastro do cliente, sem CPF ou dados bancários.";
  }else{
  const members=await prisma.organizationMember.findMany({where:{organizationId:org,active:true,role:{not:"CLIENT"},...(ownUsers?{userId:{in:ownUsers}}:{})},take:100,select:{userId:true,role:true,user:{select:{name:true}}}});
  const ids=members.map(m=>m.userId);
  const counts=await prisma.operationActivity.groupBy({by:["responsibleId","status"],where:{organizationId:org,deletedAt:null,...clientFilter,responsibleId:{in:ids},...(date?{scheduledDate:scheduleDate}:{})},_count:true});
  const times=await prisma.operationTimeEntry.groupBy({by:["userId"],where:{userId:{in:ids},activity:{organizationId:org,...clientFilter},...(date?{startedAt:date}:{})},_sum:{seconds:true}});
  items=members.slice(offset,offset+LIMIT).map(m=>({name:m.user.name,role:m.role,activities:counts.filter(c=>c.responsibleId===m.userId).map(c=>({status:c.status,count:c._count})),recordedSeconds:times.find(t=>t.userId===m.userId)?._sum.seconds||0}));total=members.length;notice="Carga observada: quantidade por status e tempo registrado, sem inferir capacidade livre ou desempenho apenas por entregas. Cronômetros ainda em execução e atividades sem estimativa podem tornar o tempo parcial.";
  }
 }else if(input.area==="calendar"){
  const where:Prisma.TeamCalendarEventWhereInput={...record,...(match?{title:match}:{}),organizationId:org,userId:member.userId,status:"ACTIVE",startsAt:date||{gte:new Date()}};
  [items,total]=await Promise.all([prisma.teamCalendarEvent.findMany({where,...page,orderBy:{startsAt:"asc"},select:{title:true,startsAt:true,endsAt:true,location:true,googleSyncStatus:true}}),prisma.teamCalendarEvent.count({where})]);notice="Agenda pessoal do usuário autenticado; compromissos sem vínculo de cliente não são atribuídos automaticamente a uma empresa.";
 }else if(input.area==="imports"){
  const where:Prisma.ImportJobWhereInput={...record,...(match?{originalName:match}:{}),module:{not:"EXCHANGE"},organizationId:org,...clientFilter,...(date?{createdAt:date}:{}),...(ownUsers?{userId:{in:ownUsers}}:{})};
  [items,total]=await Promise.all([prisma.importJob.findMany({where,...page,orderBy:{createdAt:"desc"},select:{originalName:true,module:true,status:true,createdAt:true,client:{select:{name:true}},expectedTotal:true,parsedTotal:true,difference:true,...(input.recordId?{transactions:{take:50,orderBy:{date:"asc"},select:{date:true,description:true,amount:true,type:true,category:true,costCenter:true}},_count:{select:{transactions:true}}}:{})}}),prisma.importJob.count({where})]);
 }else if(input.area==="notices"){
  const where:Prisma.NoticeWhereInput={...record,...(match?{OR:[{title:match},{body:match}]}:{}),organizationId:org,closedAt:null,AND:[{OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},{recipients:{some:{memberId:member.id,...(open?{completedAt:null}:{})}}}]};
  [items,total]=await Promise.all([prisma.notice.findMany({where,...page,orderBy:{createdAt:"desc"},select:{title:true,body:true,priority:true,dueAt:true}}),prisma.notice.count({where})]);notice="Somente avisos dos quais você é destinatário.";
 }else if(input.area==="mapping"){
  const where:Prisma.OperationalMappingWhereInput={...record,...(match?{title:match}:{}),organizationId:org,...clientFilter};
  [items,total]=await Promise.all([prisma.operationalMapping.findMany({where,...page,orderBy:{updatedAt:"desc"},select:{title:true,objective:true,status:true,owner:true,updatedAt:true}}),prisma.operationalMapping.count({where})]);
 }else if(input.area==="history"){
  const where:Prisma.AuditLogWhereInput={...record,...(match?{action:match}:{}),userId:member.userId,...(input.clientId?{entity:"Client",entityId:input.clientId}:{}),...(date?{createdAt:date}:{})};
  [items,total]=await Promise.all([prisma.auditLog.findMany({where,...page,orderBy:{createdAt:"desc"},select:{action:true,entity:true,createdAt:true}}),prisma.auditLog.count({where})]);notice="Ações do próprio usuário, sem conteúdo de credenciais ou alterações brutas.";
 }else if(input.area==="daily"){
  const where:Prisma.MeetingActionItemWhereInput={...record,...(match?{title:match}:{}),meeting:{organizationId:org,deletedAt:null,status:{not:"CANCELLED"},type:{in:dailyMeetingTypes}},...(ownUsers?{responsibleId:{in:ownUsers}}:{}),...(open?{completedAt:null}:{}),...(date?{dueAt:date}:{})};
  [items,total]=await Promise.all([prisma.meetingActionItem.findMany({where,...page,orderBy:{dueAt:"asc"},select:{title:true,dueAt:true,completedAt:true,responsible:{select:{name:true}},meeting:{select:{title:true}}}}),prisma.meetingActionItem.count({where})]);
  notice="Ações de Daily por prazo e responsável. Sem vínculo explícito de cliente; a escolha de empresa não atribui estas ações a ela.";
 }else if(input.area==="support"){
  const where:Prisma.SupportTicketWhereInput={...record,...(match?{subject:match}:{}),organizationId:org,...(!["MASTER","ADMIN"].includes(member.role)?{userId:member.userId}:{}),...(date?{createdAt:date}:{}),...(open?{status:"OPEN"}:{})};
  [items,total]=await Promise.all([prisma.supportTicket.findMany({where,...page,orderBy:{updatedAt:"desc"},select:{subject:true,status:true,priority:true,createdAt:true,updatedAt:true}}),prisma.supportTicket.count({where})]);
  notice="Chamados técnicos de suporte; não são tickets financeiros de e-mail nem atendimentos de WhatsApp.";
 }else if(input.area==="campaigns"){
  items=await prisma.$queryRaw<unknown[]>`SELECT id,title,label,"startsAt","endsAt",published FROM "HubLoginCampaign" WHERE "organizationId"=${org} AND (${input.recordId||""}='' OR id=${input.recordId||""}) AND (${term}='' OR title ILIKE ${"%"+term+"%"}) ORDER BY "startsAt" DESC,id LIMIT 20 OFFSET ${offset}`;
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
   prisma.emailConnection.findMany({where:{organizationId:org},...page,select:{email:true,active:true,lastSyncAt:true}}),
   prisma.contaAzulConnection.findMany({where:{organizationId:org,...(input.clientId?{clientId:input.clientId}:{})},...page,select:{status:true,active:true,lastSyncAt:true,client:{select:{name:true}}}}),
   prisma.whatsAppConnection.findMany({where:{organizationId:org},...page,select:{status:true,lastWebhookAt:true,lastCheckedAt:true,updatedAt:true}})
  ]);items=[...gmail.map(row=>({service:"Gmail",...row})),...ca.map(row=>({service:"Conta Azul",...row})),...whats.map(row=>({service:"WhatsApp",...row}))];notice="Estado cadastrado das conexões, limitado por serviço; não executa testes nem prova entrega. Consulte o monitor em Configurações para incidentes e relatórios.";
 }
 return {filters:{area:input.area,client_id:input.clientId||"",query:input.query||"",period_start:start||"",period_end:end||"",status:effectiveStatus,...(input.area==="email"?{email_view:input.emailView||"",email_box:input.emailBox||"",unidentified:emailUnidentified}:{}),responsible_name:responsibleName,search_term:term,record_id:input.recordId||"",offset},offset,pageSize:LIMIT,nextOffset:total!==undefined&&total>offset+items.length&&offset+LIMIT<=3000?offset+LIMIT:null,area:input.area,supportedFilters:HUB_QUERY_FILTERS[input.area],title:ASSISTANT_AREAS.find(a=>a.live===input.area)?.title,queriedAt:new Date().toISOString(),period:date?{start,end}:null,total,summary,items,limited:total===undefined||total>items.length||offset>0,notice,href:ASSISTANT_AREAS.find(a=>a.live===input.area)?.path};
}
