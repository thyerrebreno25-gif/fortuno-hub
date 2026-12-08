import 'server-only';
import {prisma} from '@/lib/prisma';
import {operationApprovalAudience} from '@/modules/operations/approval-audience';
import {OBLIGATION_START_MONTH,obligationDue} from './model';
import {readObligations} from './server';
/** Called by the existing support-maintenance gate, never by message delivery. */
export async function processObligationNotices(now=new Date()){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(now),month=today.slice(0,7);
 if(month<OBLIGATION_START_MONTH)return;
 if(today<obligationDue(month,{mode:'PAYROLL',day:3,adjust:'NONE'})!)return;
 const authors=await prisma.organizationMember.findMany({where:{active:true,role:'MASTER'},select:{id:true,organizationId:true,userId:true,role:true,user:{select:{name:true,email:true}}},orderBy:{createdAt:'asc'}}),seen=new Set<string>();
 for(const author of authors){if(seen.has(author.organizationId))continue;seen.add(author.organizationId);
  const data=await readObligations({...author,canEdit:true},month);
  const reviewers=await prisma.organizationMember.findMany({where:operationApprovalAudience(author.organizationId),select:{id:true,userId:true,role:true}});
  const existingNotices=await prisma.notice.findMany({where:{organizationId:author.organizationId,id:{in:data.clients.map(client=>`obligation-summary:${author.organizationId}:${client.id}:${month}`)}},select:{id:true,body:true,closedAt:true}});
  const byId=new Map(existingNotices.map(row=>[row.id,row]));
  for(const client of data.clients){
   const id=`obligation-summary:${author.organizationId}:${client.id}:${month}`,pending=client.items.filter(row=>row.template.active&&!['COMPLETED','DISREGARDED'].includes(row.status));
   if(!pending.length){await prisma.notice.updateMany({where:{id,organizationId:author.organizationId,closedAt:null},data:{closedAt:now}});continue;}
   const people=reviewers.filter(row=>row.role==='MASTER'||row.userId===client.operationLeaderId||row.userId===client.generalResponsibleId);if(!people.length)continue;
   const body=`${client.name} · Vencimentos de ${month.split('-').reverse().join('/')}\n\n`+pending.map(row=>`${row.template.title} · ${row.dueDate?row.dueDate.split('-').reverse().join('/'):'vencimento a definir'} · ${row.status==='REVIEW'?'aguardando aprovação':row.documents.length?'documento recebido; execução pendente':'documento pendente'}`).join('\n')+'\n\nConsulte Impostos, folha e benefícios para acompanhar.';
   const existing=byId.get(id);
   if(existing?.body===body&&!existing.closedAt)continue;
   await prisma.$transaction(async tx=>{
    const notice=await tx.notice.upsert({where:{id},create:{id,organizationId:author.organizationId,authorMemberId:author.id,scope:'MEMBERS',kind:'ALERT',priority:pending.some(row=>row.dueDate&&row.dueDate<today)?'HIGH':'NORMAL',title:'Obrigações mensais pendentes',body,clients:{create:{clientId:client.id}}},update:{body,closedAt:null,priority:pending.some(row=>row.dueDate&&row.dueDate<today)?'HIGH':'NORMAL'}});
    await tx.noticeRecipient.deleteMany({where:{noticeId:notice.id,memberId:{notIn:people.map(row=>row.id)}}});
    await tx.noticeRecipient.createMany({data:people.map(row=>({noticeId:notice.id,memberId:row.id})),skipDuplicates:true});
   });
  }
 }
}
