import {NextResponse} from "next/server";
import {getOnboardingMember,onboardingAccessDenied} from "@/modules/onboarding/auth/onboarding-auth";
import {uploadTransitionFile} from "@/modules/onboarding/transition-attachments";
import {TransitionError} from "@/modules/onboarding/transition-workflow";
type Context={params:Promise<{id:string}>};
export async function POST(request:Request,context:Context){try{
  const member=await getOnboardingMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
  const denied=await onboardingAccessDenied(member,"canEdit");if(denied)return denied;
  const {id}=await context.params,form=await request.formData(),file=form.get("file"),taskId=form.get("taskId");
  if(!(file instanceof File)||typeof taskId!=="string")return NextResponse.json({error:"Selecione o documento e a atividade."},{status:400});
  return NextResponse.json({project:await uploadTransitionFile(member,id,taskId,file)},{status:201});
}catch(error){if(error instanceof TransitionError)return NextResponse.json({error:error.message},{status:error.status});console.error("Erro ao anexar documento:",error);return NextResponse.json({error:"Não foi possível anexar o documento."},{status:500});}}
