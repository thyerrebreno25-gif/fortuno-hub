import "server-only";
import {prisma} from "@/lib/prisma";
import {jsonData,normalizeProject,transitionMembers} from "./transition-server";
import {augustoMember,EXIT_RECURRENCES_TASK} from "./transition-workflow";

/** Apply the requested change to open exits, retaining persistent task IDs,
 * completion evidence, comments and document links. No onboarding is migrated. */
export async function reconcileOffboardingRules(organizationId:string,actorId?:string){
  const candidates=await prisma.onboarding.findMany({where:{organizationId,status:{in:["OPEN","IN_PROGRESS"]},projectData:{path:["workflowType"],equals:"OFFBOARDING"}},select:{id:true,projectData:true}});
  const pending=candidates.filter(row=>(row.projectData as {offboardingRulesVersion?:number})?.offboardingRulesVersion!==2);
  if(!pending.length)return;
  const augusto=augustoMember(await transitionMembers(organizationId));if(!augusto)return;
  for(const candidate of pending)await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Onboarding" WHERE id=${candidate.id} AND "organizationId"=${organizationId} FOR UPDATE`;
    const row=await tx.onboarding.findFirst({where:{id:candidate.id,organizationId}});
    if(!row||row.status==="COMPLETED")return;
    const raw=row.projectData as Record<string,unknown>;
    if(raw?.workflowType!=="OFFBOARDING"||raw.offboardingRulesVersion===2)return;
    const project=normalizeProject(row),stages=structuredClone(project.stages||[]),stage=stages.find(stage=>stage.tasks.some(task=>task.id===EXIT_RECURRENCES_TASK));
    if(!stage)return;
    stages.splice(stages.indexOf(stage),1);stages.splice(1,0,stage);stage.department="Financeiro interno";
    for(const task of stage.tasks){
      if(task.id!==EXIT_RECURRENCES_TASK)continue;
      if(task.runningSince&&task.responsibleId!==augusto.id){task.trackedSeconds+=Math.max(0,Math.floor((Date.now()-+new Date(task.runningSince))/1000));task.runningSince=null;}
      task.role="financial";task.responsibleId=augusto.id;task.responsibleName=augusto.name||augusto.email;
    }
    let clientId=row.clientId;
    if(!clientId){const digits=(row.cnpj||"").replace(/\D/g,"");if(digits){const matches=await tx.client.findMany({where:{organizationId,document:{in:[digits,row.cnpj||""]}},select:{id:true}});if(matches.length===1)clientId=matches[0].id;}}
    await tx.onboarding.update({where:{id:row.id},data:{clientId,projectData:jsonData({...raw,stages,clientId,offboardingRulesVersion:2})}});
    await tx.onboardingHistory.create({data:{onboardingId:row.id,userId:actorId||row.createdById,action:"OFFBOARDING_RULES_APPLIED",entity:"ONBOARDING_PROJECT",entityId:stage.id,beforeData:jsonData(project.stages.find(item=>item.id===stage.id)),afterData:jsonData({position:2,stage,clientId})}});
  });
}
