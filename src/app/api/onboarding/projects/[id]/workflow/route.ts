import { NextResponse } from "next/server";
import { getOnboardingMember,onboardingAccessDenied } from "@/modules/onboarding/auth/onboarding-auth";
import { normalizeProject,transitionMembers,updateTransitionTask } from "@/modules/onboarding/transition-server";
import { TransitionError,type TransitionCommand } from "@/modules/onboarding/transition-workflow";
type Context={params:Promise<{id:string}>};
export async function PATCH(request:Request,context:Context) {
  try {
    const member=await getOnboardingMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
    const denied=await onboardingAccessDenied(member,"canEdit");if(denied)return denied;
    const {id}=await context.params,body=await request.json();
    if(!body||typeof body.stageId!=="string"||!["status","start","pause","comment","finishStage"].includes(body.action))return NextResponse.json({error:"Ação inválida."},{status:400});
    const actor=(await transitionMembers(member.organizationId)).find(user=>user.id===member.userId);
    if(!actor)return NextResponse.json({error:"Colaborador inativo ou não encontrado."},{status:403});
    const project=await updateTransitionTask(member.organizationId,id,{userId:member.userId,name:actor.name||actor.email},body as TransitionCommand,body.expectedUpdatedAt);
    return NextResponse.json({project:normalizeProject(project)});
  }catch(error){if(error instanceof TransitionError)return NextResponse.json({error:error.message},{status:error.status});if(error instanceof SyntaxError)return NextResponse.json({error:"Dados inválidos."},{status:400});console.error("Erro ao atualizar etapa:",error);return NextResponse.json({error:"Não foi possível atualizar a etapa."},{status:500});}
}
