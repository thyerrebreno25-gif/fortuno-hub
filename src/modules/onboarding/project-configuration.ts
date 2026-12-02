import "server-only";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {augustoMember,EXIT_RECURRENCES_TASK,TransitionError} from "./transition-workflow";
import {jsonData,normalizeProject,transitionMembers,validTransitionCnpj} from "./transition-server";

const configuration=z.object({
  expectedUpdatedAt:z.iso.datetime(),companyName:z.string().trim().min(2).max(500),
  tradeName:z.string().trim().max(500),cnpj:z.string().trim().max(18),
  contactName:z.string().trim().max(500),contactPhone:z.string().trim().max(100),contactEmail:z.union([z.email(),z.literal("")]),
  team:z.string().trim().max(500),notes:z.string().trim().max(10000),
  startDate:z.iso.date(),expectedEndDate:z.iso.date(),
  stageOwners:z.record(z.string(),z.string().min(1)).default({}),
});

export async function configureOnboarding(member:{organizationId:string;userId:string;role:string},id:string,input:unknown) {
  if(member.role!=="MASTER")throw new TransitionError("Somente o Master pode editar a configuração de um processo iniciado.",403);
  const parsed=configuration.safeParse(input);
  if(!parsed.success)throw new TransitionError("Confira os dados do cliente, datas e responsáveis.");
  const body=parsed.data;
  if(body.cnpj&&!validTransitionCnpj(body.cnpj))throw new TransitionError("Informe um CNPJ válido.");
  if(body.expectedEndDate<body.startDate)throw new TransitionError("A conclusão não pode ser anterior ao início.");
  const members=await transitionMembers(member.organizationId),now=new Date();
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Onboarding" WHERE id=${id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
    const row=await tx.onboarding.findFirst({where:{id,organizationId:member.organizationId}});
    if(!row)throw new TransitionError("Processo não encontrado.",404);
    if(row.updatedAt.toISOString()!==body.expectedUpdatedAt)throw new TransitionError("O processo foi atualizado. Reabra a edição para continuar.",409);
    const project=normalizeProject(row),stages=structuredClone(project.stages||[]);
    for(const [stageId,userId] of Object.entries(body.stageOwners)){
      const stage=stages.find(stage=>stage.id===stageId),owner=members.find(person=>person.id===userId);
      if(!stage||!owner)throw new TransitionError("Selecione colaboradores ativos da organização para etapas existentes.");
      for(const task of stage.tasks){
        if(project.workflowType==="OFFBOARDING"&&task.id===EXIT_RECURRENCES_TASK&&augustoMember(members)?.id!==owner.id)throw new TransitionError("A desativação de recorrências é sempre de Augusto.");
        if(task.responsibleId!==owner.id&&task.runningSince){task.trackedSeconds+=Math.max(0,Math.floor((+now-+new Date(task.runningSince))/1000));task.runningSince=null;}
        task.responsibleId=owner.id;task.responsibleName=owner.name||owner.email;
      }
    }
    // Preserve snapshots, attachments (including private paths), status, checks,
    // comments and completion history. Assignment changes never rebuild stages.
    const assignments={...project.assignments};
    for(const role of Object.keys(assignments) as Array<keyof typeof assignments>){
      const owners=[...new Set(stages.flatMap(stage=>stage.tasks).filter(task=>task.role===role).map(task=>task.responsibleId))];
      if(owners.length===1&&owners[0])assignments[role]=owners[0];
    }
    const supervisor=members.find(person=>person.id===assignments.supervisor),operator=members.find(person=>person.id===assignments.operator);
    const fields={companyName:body.companyName,tradeName:body.tradeName,cnpj:body.cnpj,contactName:body.contactName,contactPhone:body.contactPhone,contactEmail:body.contactEmail,team:body.team,notes:body.notes,startDate:body.startDate,expectedEndDate:body.expectedEndDate};
    const data={...row.projectData as object,...fields,stages,...(project.assignments?{assignments}:{})};
    const updated=await tx.onboarding.update({where:{id},data:{...fields,startDate:new Date(body.startDate+"T12:00:00Z"),expectedEndDate:new Date(body.expectedEndDate+"T12:00:00Z"),projectData:jsonData(data),...(supervisor?{supervisor:supervisor.name||supervisor.email,responsibleName:supervisor.name||supervisor.email,responsibleId:supervisor.id}:{}),...(operator?{analystLead:operator.name||operator.email}:{})}});
    await tx.onboardingHistory.create({data:{onboardingId:id,userId:member.userId,action:"PROJECT_CONFIGURATION_UPDATED",entity:"ONBOARDING_PROJECT",entityId:id,beforeData:row.projectData??undefined,afterData:jsonData({fields,stageOwners:body.stageOwners})}});
    return normalizeProject(updated);
  });
}
