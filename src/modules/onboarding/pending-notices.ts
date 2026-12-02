import "server-only";
import {prisma} from "@/lib/prisma";
import {normalizeProject} from "./transition-server";
import {isTransition,stageUnlocked,taskDone} from "./transition-workflow";
import {reconcileOffboardingRules} from "./offboarding-rules";

/** A stable notice per released stage and assignee. Reading the inbox reconciles
 * completed stages and reassignment without creating a notice on every poll. */
export async function syncOnboardingNotices(organizationId:string,now=new Date()){
  await reconcileOffboardingRules(organizationId);
  return prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"onboarding-notices:"+organizationId}))`;
    const [rows,members,existing]=await Promise.all([
      tx.onboarding.findMany({where:{organizationId,status:{in:["OPEN","IN_PROGRESS"]}},orderBy:{createdAt:"asc"}}),
      tx.organizationMember.findMany({where:{organizationId,active:true,role:{not:"CLIENT"}},select:{id:true,userId:true,user:{select:{name:true,email:true}}}}),
      tx.notice.findMany({where:{organizationId,id:{startsWith:"onboarding-open:"}},select:{id:true,title:true,body:true,dueAt:true,closedAt:true}}),
    ]);
    const desired=new Set<string>();
    for(const row of rows){
      const project=normalizeProject(row);
      const firstLegacyPending=!isTransition(project)?project.stages?.find(stage=>stage.tasks.some(task=>!taskDone(task))):null;
      for(const stage of project.stages||[]){
        if(isTransition(project)&&(!stageUnlocked(project,stage.id)||stage.completedAt))continue;
        if(firstLegacyPending&&stage.id!==firstLegacyPending.id)continue;
        // Older snapshots kept the supervisor/analyst name as text. Resolve
        // only an unambiguous active organization member, never a global name.
        const legacyName=!isTransition(project)?(/gerencial/i.test(stage.department)?project.supervisor||project.responsible:/operação/i.test(stage.department)?project.analystLead:""):"";
        const normalized=legacyName.trim().toLocaleLowerCase('pt-BR');
        const matches=normalized?members.filter(member=>{const name=member.user?.name?.trim().toLocaleLowerCase('pt-BR')||"";return name===normalized||name.startsWith(normalized+" ");}):[];
        const fallback=matches.length===1?matches[0].userId:undefined;
        const owners=new Set(stage.tasks.filter(task=>!taskDone(task)||isTransition(project)).map(task=>task.responsibleId||fallback).filter(Boolean));
        for(const ownerId of owners){
          const recipient=members.find(member=>member.userId===ownerId);if(!recipient)continue;
          const pending=stage.tasks.filter(task=>(task.responsibleId||fallback)===ownerId&&!taskDone(task));
          if(!isTransition(project)&&!pending.length)continue;
          const id=`onboarding-open:${project.id}:${stage.id}:${ownerId}`;desired.add(id);
          const title=`${project.workflowType==="OFFBOARDING"?"Offboarding":"Onboarding"} · etapa pendente`;
          const body=`Cliente: ${project.companyName}\nEtapa: ${stage.name}\n${pending.length?`${pending.length} item(ns) em aberto:\n${pending.map(task=>"• "+task.title).join("\n")}`:"Checklist concluído. Finalize a etapa para liberar a próxima."}\nAbrir processo: /onboarding?project=${encodeURIComponent(project.id)}`;
          const old=existing.find(notice=>notice.id===id);
          if(!old){await tx.notice.create({data:{id,organizationId,authorMemberId:members.find(member=>member.userId===row.createdById)?.id||recipient.id,scope:"MEMBERS",kind:"REMINDER",priority:"NORMAL",title,body,dueAt:row.expectedEndDate,recipients:{create:[{memberId:recipient.id}]}}});}
          else if(old.closedAt||old.title!==title||old.body!==body||old.dueAt?.toISOString()!==row.expectedEndDate.toISOString()){
            await tx.notice.update({where:{id},data:{title,body,dueAt:row.expectedEndDate,closedAt:null}});
            if(old.closedAt)await tx.noticeRecipient.updateMany({where:{noticeId:id},data:{completedAt:null,viewedAt:null}});
          }
        }
      }
    }
    const obsolete=existing.filter(notice=>!notice.closedAt&&!desired.has(notice.id)).map(notice=>notice.id);
    if(obsolete.length){await tx.notice.updateMany({where:{organizationId,id:{in:obsolete}},data:{closedAt:now}});await tx.noticeRecipient.updateMany({where:{noticeId:{in:obsolete}},data:{completedAt:now}});}
    return {pending:desired.size};
  },{timeout:15000});
}
