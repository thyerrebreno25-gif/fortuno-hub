import "server-only";
import {planStageDeadlines,releaseNextStage} from "./stage-deadlines";
import type { Onboarding, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import {normalizeText} from "@/modules/clients/utils/client-normalizers";
import type { Project, TransitionAttachment, TransitionMember } from "./project-types";
import { assignedStages, applyTransitionCommand, isTransition, TRANSITION_VERSION, TransitionError, type TransitionCommand } from "./transition-workflow";

export const jsonData = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const text=z.string().trim().max(500);
const creation=z.object({
  stageDays:z.record(z.string().max(80),z.number().int().min(1).max(365)).optional(),
  workflowType:z.enum(["ONBOARDING","OFFBOARDING"]),
  companyName:text.min(2),tradeName:text.default(""),cnpj:text.min(14),
  contactName:text.default(""),contactPhone:text.default(""),contactEmail:z.string().trim().max(254).refine(value=>!value||z.email().safeParse(value).success).default(""),
  startDate:z.iso.date(),expectedEndDate:z.iso.date(),team:text.min(2),
  notes:z.string().trim().max(10000).default(""),clientId:z.string().trim().max(128).nullish(),
  assignments:z.object({commercial:text,financial:text.min(1),supervisor:text.min(1),operator:text.min(1),manager:text.min(1)}),
  itemOwners:z.record(z.string(),text).default({}),handoverReceived:z.boolean().default(false),
  registration:z.record(z.string().max(80),z.string().trim().max(2000)).default({}),
});
export function validTransitionCnpj(value:string) {
  const cnpj=value.replace(/\D/g,"");if(cnpj.length!==14||/^(\d)\1+$/.test(cnpj))return false;
  const digit=(length:number)=>{let sum=0,weight=length-7;for(let i=0;i<length;i++){sum+=Number(cnpj[i])*weight--;if(weight<2)weight=9;}const remainder=sum%11;return remainder<2?0:11-remainder;};
  return digit(12)===Number(cnpj[12])&&digit(13)===Number(cnpj[13]);
}
export function normalizeProject(row:Onboarding): Project {
  const data=(row.projectData&&typeof row.projectData==="object"&&!Array.isArray(row.projectData)?row.projectData:{}) as unknown as Project;
  return {...data,id:row.id,companyName:row.companyName??data.companyName??"",tradeName:row.tradeName??data.tradeName??"",cnpj:row.cnpj??data.cnpj??"",contactName:row.contactName??data.contactName??"",contactPhone:row.contactPhone??data.contactPhone??"",contactEmail:row.contactEmail??data.contactEmail??"",supervisor:row.supervisor??data.supervisor??"",analystLead:row.analystLead??data.analystLead??"",team:row.team??data.team??"",responsible:row.responsibleName??data.responsible??"",startDate:row.startDate.toISOString().slice(0,10),expectedEndDate:row.expectedEndDate.toISOString().slice(0,10),status:row.status as Project["status"],notes:row.notes??data.notes??"",createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString(),attachments:(data.attachments||[]).map(file=>({id:file.id,taskId:file.taskId,name:file.name,size:file.size,mimeType:file.mimeType,uploadedById:file.uploadedById,createdAt:file.createdAt}))};
}
export async function transitionMembers(organizationId:string):Promise<TransitionMember[]> {
  const members=await prisma.organizationMember.findMany({where:{organizationId,active:true,role:{not:"CLIENT"}},select:{user:{select:{id:true,name:true,email:true}}},orderBy:{user:{name:"asc"}}});
  return members.map(member=>member.user);
}
export async function createTransition(organizationId:string,userId:string,input:unknown) {
  const parsed=creation.safeParse(input);if(!parsed.success)throw new TransitionError("Preencha os dados do cliente, datas, equipe e responsáveis válidos.");
  const body=parsed.data;
  if(!validTransitionCnpj(body.cnpj))throw new TransitionError("Informe um CNPJ válido.");
  if(body.expectedEndDate<body.startDate)throw new TransitionError("A conclusão prevista não pode ser anterior ao início.");
  if(body.workflowType==="ONBOARDING"&&!body.assignments.commercial)throw new TransitionError("Selecione o responsável comercial.");
  const members=await transitionMembers(organizationId);
  const required=body.workflowType==="ONBOARDING"?Object.values(body.assignments):[body.assignments.financial,body.assignments.supervisor,body.assignments.operator,body.assignments.manager];
  if(required.some(id=>!members.some(member=>member.id===id)))throw new TransitionError("Os responsáveis precisam ser colaboradores ativos desta organização.");
  let stages=assignedStages(body.workflowType,body.assignments,members,body.itemOwners);
  let holidays=new Set<string>();
  if(body.stageDays){
    const rows=await prisma.operationHoliday.findMany({where:{organizationId},select:{date:true}});
    holidays=new Set(rows.map(row=>row.date.toISOString().slice(0,10)));
    try{stages=planStageDeadlines(stages,body.stageDays,body.startDate,holidays);}
    catch(error){throw new TransitionError(error instanceof Error?error.message:"Prazos inválidos.");}
    if(body.workflowType==="ONBOARDING")body.expectedEndDate=stages.at(-1)!.plannedDue!;
  }
  const now=new Date();
  if(body.workflowType==="ONBOARDING"&&body.handoverReceived){const first=stages[0];first.completedAt=now.toISOString();first.completedBy=userId;if(body.stageDays)releaseNextStage(stages,0,now,holidays);first.tasks.forEach(task=>{task.status="NOT_APPLICABLE";task.notApplicableReason="Repasse comercial concluído antes da abertura do onboarding.";});}
  const name=(id:string)=>{const member=members.find(member=>member.id===id);return member?.name||member?.email||"";};
  const digits=body.cnpj.replace(/\D/g,"");
  const cnpj=digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,"$1.$2.$3/$4-$5");
  return prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"transition-create:"+organizationId+":"+digits}))`;
    const selected=body.clientId?await tx.client.findFirst({where:{id:body.clientId,organizationId},select:{id:true,document:true}}):null;
    if(body.clientId&&!selected)throw new TransitionError("Cliente não encontrado nesta organização.",404);
    if(selected?.document&&selected.document.replace(/\D/g,"")!==digits)throw new TransitionError("O CNPJ informado não corresponde ao cliente selecionado.");
    const existing=await tx.onboarding.findMany({where:{organizationId,cnpj:{in:[digits,cnpj]},status:{in:["OPEN","IN_PROGRESS"]}},select:{projectData:true}});
    if(existing.some(row=>{const data=row.projectData as Record<string,unknown>|null;return (data?.workflowType||"ONBOARDING")===body.workflowType;}))throw new TransitionError("Já existe um processo deste tipo em andamento para este CNPJ.",409);
    const candidates=await tx.client.findMany({where:{organizationId,OR:[{document:{in:[digits,cnpj]}},{normalizedName:normalizeText(body.companyName)}]},select:{id:true,document:true}});
    if(candidates.some(client=>client.document&&client.document.replace(/\D/g,"")!==digits))throw new TransitionError("Já existe um cliente com este nome e outro CNPJ. Confira o cadastro.",409);
    let clientId=selected?.id||candidates[0]?.id;
    if(selected&&candidates.some(client=>client.id!==selected.id))throw new TransitionError("Este CNPJ pertence a outro cadastro de cliente.",409);
    if(!clientId&&body.workflowType==="OFFBOARDING")throw new TransitionError("Selecione o cliente cadastrado para registrar sua saída.");
    if(!clientId){
      const client=await tx.client.create({data:{organizationId,name:body.companyName,normalizedName:normalizeText(body.companyName),document:digits,active:true,operationalEmail:body.contactEmail||null,operationLeaderId:body.assignments.supervisor,generalResponsibleId:body.assignments.operator,serviceSquad:body.team==="Força Tática Financeira"?"SQUAD_1":body.team==="Elite do Fluxo"?"SQUAD_2":null,notionSquad:body.team}});
      clientId=client.id;
      await tx.auditLog.create({data:{userId,action:"CLIENT_CREATED_FROM_ONBOARDING",entity:"Client",entityId:client.id,afterData:jsonData({name:body.companyName,document:digits})}});
    }
    const project={...body,clientId,cnpj,workflowVersion:TRANSITION_VERSION,...(body.workflowType==="OFFBOARDING"?{offboardingRulesVersion:2}:{}),stages,supervisor:name(body.assignments.supervisor),analystLead:name(body.assignments.operator),responsible:name(body.assignments.supervisor),attachments:[]};
    return tx.onboarding.create({data:{organizationId,createdById:userId,clientId,companyName:body.companyName,tradeName:body.tradeName||null,cnpj,contactName:body.contactName||null,contactPhone:body.contactPhone||null,contactEmail:body.contactEmail||null,supervisor:project.supervisor,analystLead:project.analystLead,team:body.team,responsibleName:project.responsible,responsibleId:body.assignments.supervisor,status:body.handoverReceived&&body.workflowType==="ONBOARDING"?"IN_PROGRESS":"OPEN",startDate:new Date(body.startDate+"T12:00:00Z"),expectedEndDate:new Date(body.expectedEndDate+"T12:00:00Z"),notes:body.notes||null,projectData:jsonData(project),history:{create:{userId,action:"TRANSITION_CREATED",entity:"ONBOARDING_PROJECT",afterData:jsonData({workflowType:body.workflowType,workflowVersion:TRANSITION_VERSION,assignments:body.assignments,handoverReceived:body.handoverReceived})}}}});
  });
}
export function transitionParticipant(project:Project,userId:string) {
  return Boolean(project.stages?.some(stage=>stage.tasks.some(task=>task.responsibleId===userId)));
}
export async function updateTransitionTask(organizationId:string,id:string,actor:{userId:string;name:string},command:TransitionCommand,expectedUpdatedAt:unknown) {
  if(typeof expectedUpdatedAt!=="string"||!Number.isFinite(+new Date(expectedUpdatedAt)))throw new TransitionError("Atualize o processo antes de salvar.",409);
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Onboarding" WHERE id=${id} AND "organizationId"=${organizationId} FOR UPDATE`;
    const row=await tx.onboarding.findFirst({where:{id,organizationId}});if(!row)throw new TransitionError("Processo não encontrado.",404);
    const project=normalizeProject(row);if(!isTransition(project))throw new TransitionError("Este processo usa o modelo anterior.",409);
    if(row.updatedAt.toISOString()!==expectedUpdatedAt)throw new TransitionError("O processo foi atualizado por outra pessoa. Recarregue para continuar.",409);
    const commandTime=new Date();
    const next=applyTransitionCommand(project,command,actor,commandTime);
    if(command.action==="finishStage"&&project.stages.some(stage=>stage.durationBusinessDays)){const rows=await tx.operationHoliday.findMany({where:{organizationId},select:{date:true}});releaseNextStage(next.stages,next.stages.findIndex(stage=>stage.id===command.stageId),commandTime,new Set(rows.map(row=>row.date.toISOString().slice(0,10))));}
    // Commands can change only one assigned task or close its stage. Preserve
    // stored attachment paths; the browser receives only the public metadata.
    const stored=row.projectData as Record<string,Prisma.JsonValue>;
    const updated=await tx.onboarding.update({where:{id},data:{projectData:jsonData({...stored,stages:next.stages,status:next.status}),status:next.status,completedAt:next.status==="COMPLETED"?new Date():null}});
    await tx.onboardingHistory.create({data:{onboardingId:id,userId:actor.userId,action:command.action==="finishStage"?"STAGE_COMPLETED":"TASK_UPDATED",entity:"ONBOARDING_PROJECT",entityId:command.taskId||command.stageId,beforeData:jsonData(project.stages.find(stage=>stage.id===command.stageId)),afterData:jsonData(next.stages.find(stage=>stage.id===command.stageId))}});
    return updated;
  });
}

export type StoredTransitionAttachment=TransitionAttachment&{storagePath:string};
