import 'server-only';
import {createHash} from 'node:crypto';
import {prisma} from '@/lib/prisma';
import {operationApprovalAudience} from '@/modules/operations/approval-audience';
import {trackingMonthInput,defaultObligations,obligationDue,templateInput,type ObligationTemplate,type ObligationRow,type ObligationDocument} from './model';
import {ObligationError,obligationClientScope,defaultObligationView,type ObligationViewScope,requireObligationClient,type ObligationMember} from './access';
import {object} from '@/modules/notion/model';
export const obligationId=(org:string,client:string,month:string,kind:string)=>createHash('sha256').update(JSON.stringify([org,client,month,kind])).digest('hex');
export async function readObligations(member:ObligationMember,month:string,requestedScope?:ObligationViewScope){
 trackingMonthInput.parse(month);
 const scope=requestedScope||defaultObligationView(member);
 const visibleScope=await obligationClientScope(member,scope);
 const [clients,notion,stored,templates,members]=await Promise.all([
  prisma.client.findMany({where:{...visibleScope,active:true},select:{id:true,name:true,notionSquad:true,payableResponsibleId:true,receivableResponsibleId:true,operationLeaderId:true,generalResponsibleId:true},orderBy:{name:'asc'},take:2001}),
  prisma.notionConnection.findUnique({where:{organizationId:member.organizationId},select:{clientSyncState:true,clientSyncAt:true}}),
  prisma.$queryRaw<ObligationRow[]>`SELECT * FROM "HubObligation" WHERE "organizationId"=${member.organizationId} AND month=${month}`,
  prisma.$queryRaw<Array<{clientId:string;kind:string;data:ObligationTemplate;revision:number}>>`SELECT * FROM "HubObligationTemplate" WHERE "organizationId"=${member.organizationId}`,
  prisma.organizationMember.findMany({where:{organizationId:member.organizationId,active:true,role:{not:'CLIENT'}},select:{user:{select:{id:true,name:true,email:true}}},orderBy:{user:{name:'asc'}}})]);
 if(clients.length>2000)throw new ObligationError('Há muitos clientes para esta visão. Refine a carteira.',422);
 const editableIds=scope===defaultObligationView(member)?new Set(clients.map(c=>c.id)):new Set((await prisma.client.findMany({where:{...await obligationClientScope(member),active:true},select:{id:true},take:2001})).map(c=>c.id));
 const state=object(notion?.clientSyncState);
 return {month,scope,canManage:member.canManage!==false&&['MASTER','ADMIN','MANAGER'].includes(member.role),canEdit:member.canEdit,notionSyncedAt:notion?.clientSyncAt?.toISOString()||null,members:members.map(row=>row.user),clients:clients.map(client=>{
  const regime=String(object(state[client.id]).taxRegime||''),rules=new Map(defaultObligations(regime,client.payableResponsibleId).map(row=>[row.kind,row]));
  for(const saved of templates.filter(row=>row.clientId===client.id))rules.set(saved.kind,{...saved.data,source:saved.data.source||'MANUAL'});
  return {...client,canReadDocuments:editableIds.has(client.id),canEdit:member.canEdit!==false&&editableIds.has(client.id),canManage:member.canManage!==false&&['MASTER','ADMIN','MANAGER'].includes(member.role)&&editableIds.has(client.id),regime,items:[...rules.values()].map(template=>{const actual=stored.find(row=>row.clientId===client.id&&row.kind===template.kind),row=actual||{id:obligationId(member.organizationId,client.id,month,template.kind),organizationId:member.organizationId,clientId:client.id,month,kind:template.kind,status:'PENDING' as const,dueDate:obligationDue(month,template.rule),responsibleId:template.responsibleId,documents:[],reason:'',requestedBy:null,decidedBy:null,noticeId:null,revision:0,updatedAt:new Date().toISOString()};return {...row,template,templateRevision:templates.find(t=>t.clientId===client.id&&t.kind===template.kind)?.revision||0};})};})};
}
export async function saveObligationTemplate(member:ObligationMember,clientId:string,input:unknown,revision:number){
 const data=templateInput.parse(input);await requireObligationClient(member,clientId,true);if(member.canManage===false||!['MASTER','ADMIN','MANAGER'].includes(member.role))throw new ObligationError('Somente a gestão configura obrigações.',403);
 if(data.responsibleId&&!await prisma.organizationMember.findFirst({where:{organizationId:member.organizationId,userId:data.responsibleId,active:true,role:{not:'CLIENT'}},select:{id:true}}))throw new ObligationError('Responsável inválido.');
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'obligation-template:'+member.organizationId+':'+clientId+':'+data.kind}))`;
  const [current]=await tx.$queryRaw<Array<{revision:number}>>`SELECT revision FROM "HubObligationTemplate" WHERE "organizationId"=${member.organizationId} AND "clientId"=${clientId} AND kind=${data.kind} FOR UPDATE`;
  if((current?.revision||0)!==revision)throw new ObligationError('A configuração foi alterada. Atualize a tela.',409);
  if(current)await tx.$executeRaw`UPDATE "HubObligationTemplate" SET data=${JSON.stringify(data)}::jsonb,revision=revision+1,"updatedAt"=CURRENT_TIMESTAMP WHERE "organizationId"=${member.organizationId} AND "clientId"=${clientId} AND kind=${data.kind}`;
  else await tx.$executeRaw`INSERT INTO "HubObligationTemplate" ("organizationId","clientId",kind,data) VALUES (${member.organizationId},${clientId},${data.kind},${JSON.stringify(data)}::jsonb)`;
  await tx.auditLog.create({data:{userId:member.userId,entity:'Client',entityId:clientId,action:'OBLIGATION_TEMPLATE_UPDATED',afterData:{kind:data.kind,active:data.active}}});return {ok:true};
 });
}
export type ObligationChange={clientId:string;month:string;kind:string;revision:number;action:'receive'|'complete'|'reopen'|'request-disregard'|'approve'|'reject'|'set-date';reason?:string;dueDate?:string|null;document?:ObligationDocument};
export async function changeObligation(member:ObligationMember,input:ObligationChange){
 trackingMonthInput.parse(input.month);
 const client=await requireObligationClient(member,input.clientId,true),view=await readObligations(member,input.month),source=view.clients.find(c=>c.id===input.clientId)?.items.find(row=>row.kind===input.kind);
 if(!source)throw new ObligationError('Obrigação não encontrada.',404);
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'obligation:'+source.id}))`;
  const [saved]=await tx.$queryRaw<ObligationRow[]>`SELECT * FROM "HubObligation" WHERE id=${source.id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
  const current=saved||source;if(!source.template.active&&!saved)throw new ObligationError('A recorrência está inativa.',409);if((saved?.revision||0)!==input.revision)throw new ObligationError('Esta obrigação mudou. Atualize a tela.',409);
  if(!saved)await tx.$executeRaw`INSERT INTO "HubObligation" (id,"organizationId","clientId",month,kind,"dueDate","responsibleId",revision) VALUES (${source.id},${member.organizationId},${input.clientId},${input.month},${input.kind},${source.dueDate},${source.responsibleId},0)`;
  const next={...current,documents:[...current.documents]};
  const decision=['approve','reject'].includes(input.action),manager=member.canManage!==false&&['MASTER','ADMIN','MANAGER'].includes(member.role);
  if(decision){
   if(!manager||!await tx.organizationMember.findFirst({where:{...operationApprovalAudience(member.organizationId),userId:member.userId},select:{id:true}}))throw new ObligationError('Somente o gestor operacional pode decidir.',403);
   if(current.status!=='REVIEW')throw new ObligationError('A solicitação já foi decidida.',409);
   if(current.requestedBy===member.userId&&member.role!=='MASTER')throw new ObligationError('Outro gestor precisa analisar sua solicitação.',403);
   next.status=input.action==='approve'?'DISREGARDED':next.documents.length?'RECEIVED':'PENDING';next.decidedBy=member.userId;
  }else{
   if(current.status==='REVIEW')throw new ObligationError('A obrigação aguarda aprovação do gestor.',409);
   if(input.action==='receive'){if(!input.document)throw new ObligationError('Anexe a guia ou selecione um documento recebido.');if(current.status==='DISREGARDED')throw new ObligationError('Reabra a obrigação antes de anexar.');if(next.documents.length>=25)throw new ObligationError('Limite de 25 documentos por obrigação.');if(next.documents.some(row=>row.id===input.document!.id))return {ok:true};next.documents.push(input.document);next.status='RECEIVED';}
   else if(input.action==='complete'){if(!next.documents.length)throw new ObligationError('Registre o documento antes de concluir.');next.status='COMPLETED';}
   else if(input.action==='reopen'){if(current.status==='DISREGARDED'&&!manager)throw new ObligationError('Solicite a reabertura à gestão.',403);next.status=next.documents.length?'RECEIVED':'PENDING';}
   else if(input.action==='set-date'){if(!manager)throw new ObligationError('Somente a gestão ajusta vencimentos.',403);next.dueDate=input.dueDate||null;}
   else if(input.action==='request-disregard'){
    if((input.reason||'').trim().length<5)throw new ObligationError('Informe a justificativa.');if(['COMPLETED','DISREGARDED'].includes(current.status))throw new ObligationError('A obrigação já está encerrada.',409);
    const author=await tx.organizationMember.findFirstOrThrow({where:{organizationId:member.organizationId,userId:member.userId},select:{id:true}}),reviewers=await tx.organizationMember.findMany({where:{AND:[operationApprovalAudience(member.organizationId),{OR:[{role:'MASTER'},{userId:client.operationLeaderId||client.generalResponsibleId||''}]}]},select:{id:true}});
    if(!reviewers.length)throw new ObligationError('Não há gestor cadastrado para analisar.');
    next.status='REVIEW';next.reason=input.reason!.trim();next.requestedBy=member.userId;next.noticeId='obligation-review:'+source.id+':'+(input.revision+1);
    await tx.notice.create({data:{id:next.noticeId,organizationId:member.organizationId,authorMemberId:author.id,scope:'MEMBERS',kind:'ALERT',priority:'HIGH',title:'Aprovar desconsideração de obrigação',body:`${client.name} · ${source.template.title} · ${input.month}\nJustificativa: ${next.reason}\nAnalise em Impostos, folha e benefícios.`,recipients:{create:reviewers.map(row=>({memberId:row.id}))}}});
   }
  }
  if(next.noticeId&&decision)await tx.notice.updateMany({where:{id:next.noticeId,organizationId:member.organizationId},data:{closedAt:new Date()}});
  const remaining=view.clients.find(row=>row.id===input.clientId)!.items.filter(row=>row.id!==source.id&&row.template.active&&!['COMPLETED','DISREGARDED'].includes(row.status));
  if(['COMPLETED','DISREGARDED'].includes(next.status)&&!remaining.length)await tx.notice.updateMany({where:{id:'obligation-summary:'+member.organizationId+':'+input.clientId+':'+input.month,organizationId:member.organizationId,closedAt:null},data:{closedAt:new Date()}});
  await tx.$executeRaw`UPDATE "HubObligation" SET status=${next.status},"dueDate"=${next.dueDate},documents=${JSON.stringify(next.documents)}::jsonb,reason=${next.reason},"requestedBy"=${next.requestedBy},"decidedBy"=${next.decidedBy},"noticeId"=${next.noticeId},revision=revision+1,"updatedAt"=CURRENT_TIMESTAMP WHERE id=${source.id} AND "organizationId"=${member.organizationId}`;
  await tx.auditLog.create({data:{userId:member.userId,entity:'HubObligation',entityId:source.id,action:'OBLIGATION_'+input.action.toUpperCase().replaceAll('-','_'),afterData:{clientId:input.clientId,month:input.month,kind:input.kind,status:next.status}}});return {ok:true};
 });
}
