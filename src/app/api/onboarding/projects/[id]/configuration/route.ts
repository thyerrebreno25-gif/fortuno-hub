import {NextResponse} from "next/server";
import {getOnboardingMember,onboardingAccessDenied} from "@/modules/onboarding/auth/onboarding-auth";
import {configureOnboarding} from "@/modules/onboarding/project-configuration";
import {TransitionError} from "@/modules/onboarding/transition-workflow";
export async function PATCH(request:Request,context:{params:Promise<{id:string}>}){
  try{
    const member=await getOnboardingMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
    const denied=await onboardingAccessDenied(member,"canEdit");if(denied)return denied;
    if(member.role!=="MASTER")return NextResponse.json({error:"Somente o Master pode editar a configuração."},{status:403});
    const {id}=await context.params;
    return NextResponse.json({project:await configureOnboarding(member,id,await request.json())});
  }catch(error){if(error instanceof TransitionError)return NextResponse.json({error:error.message},{status:error.status});if(error instanceof SyntaxError)return NextResponse.json({error:"Dados inválidos."},{status:400});console.error("Erro ao editar processo:",error);return NextResponse.json({error:"Não foi possível editar o processo."},{status:500});}
}
