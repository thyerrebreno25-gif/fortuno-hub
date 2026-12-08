import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getOperationMember} from '@/modules/operations/auth';
import {analyticsPeriod,brazilDay} from '@/modules/operations/analytics';
import {adHocEntries} from '@/modules/operations/ad-hoc-server';
import {buildCollaboratorPanel} from '@/modules/collaborators/model';
import {effortReferences} from '@/modules/collaborators/effort-server';
export async function GET(request:Request){try{
 const member=await getOperationMember("COLLABORATORS");if(!member)return NextResponse.json({error:'Sem acesso ao painel.'},{status:403});
 const params=new URL(request.url).searchParams,today=brazilDay(),period=analyticsPeriod(params.get('from')||today.slice(0,7)+'-01',params.get('to')||today);
 const people=await prisma.organizationMember.findMany({where:{organizationId:member.organizationId,active:true,role:{not:'CLIENT'},...(['MASTER','ADMIN'].includes(member.role)?{}:member.role==='MANAGER'?{OR:[{userId:member.userId},{teamLeader:{userId:member.userId}}]}:{userId:member.userId})},select:{role:true,user:{select:{id:true,name:true,email:true,avatar:true}}}}),ids=people.map(row=>row.user.id);
 const now=new Date();
 const [tasks,entries,clients,avulsa,references]=await Promise.all([
  prisma.operationActivity.findMany({where:{organizationId:member.organizationId,deletedAt:null,responsibleId:{in:ids},OR:[{status:{notIn:['COMPLETED','DISREGARDED']},OR:[{scheduledDate:{lte:new Date(period.to+'T23:59:59Z')}},{scheduledDate:null}]},{completedAt:{gte:period.start,lt:period.end}},{scheduledDate:{gte:new Date(period.from+'T00:00Z'),lte:new Date(period.to+'T23:59:59Z')}}]},select:{id:true,clientId:true,processId:true,process:{select:{name:true}},title:true,status:true,responsibleId:true,department:true,scheduledDate:true,dueAt:true,completedAt:true,createdAt:true,blockedReason:true,client:{select:{name:true}}},take:20001}),
  prisma.operationTimeEntry.findMany({where:{userId:{in:ids},activity:{organizationId:member.organizationId,deletedAt:null},startedAt:{lt:period.end},OR:[{endedAt:{gte:period.start}},{endedAt:null}]},select:{activityId:true,userId:true,startedAt:true,endedAt:true,seconds:true,source:true},take:50001}),
  prisma.client.findMany({where:{organizationId:member.organizationId,active:true,OR:[{payableResponsibleId:{in:ids}},{receivableResponsibleId:{in:ids}}]},select:{payableResponsibleId:true,receivableResponsibleId:true}}),
  adHocEntries(member.organizationId,period.from,period.to,now,ids),
  effortReferences(member.organizationId,ids,new Date(Math.min(+now,+period.end))),
 ]);
 if(tasks.length>20000||entries.length>50000)return NextResponse.json({error:'Período extenso. Reduza as datas para consultar os totais completos.'},{status:422});
 const totals=tasks.length?await prisma.operationTimeEntry.groupBy({by:['activityId'],where:{activityId:{in:tasks.map(row=>row.id)},activity:{organizationId:member.organizationId},endedAt:{not:null,lte:period.end}},_sum:{seconds:true}}):[];
 const spent=new Map(totals.map(row=>[row.activityId,Math.max(0,row._sum.seconds||0)]));
 for(const entry of entries)if(!entry.endedAt)spent.set(entry.activityId,(spent.get(entry.activityId)||0)+Math.max(0,Math.floor((Math.min(+now,+period.end)-+entry.startedAt)/1000)));
 const result=buildCollaboratorPanel(people.map(row=>({...row.user,role:row.role,departments:[...(clients.some(c=>c.payableResponsibleId===row.user.id)?['Contas a pagar']:[]),...(clients.some(c=>c.receivableResponsibleId===row.user.id)?['Contas a receber']:[])]})),tasks.map(task=>({...task,workedSeconds:spent.get(task.id)||0})),[...entries,...avulsa],period,now,references);
 return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return NextResponse.json({error:error instanceof Error&&/datas|período|Selecione|Informe/i.test(error.message)?error.message:'Não foi possível consultar o painel do colaborador.'},{status:400});}}
