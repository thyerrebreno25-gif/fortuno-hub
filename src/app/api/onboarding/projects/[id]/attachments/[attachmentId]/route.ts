import {NextResponse} from "next/server";
import {getOnboardingMember,onboardingAccessDenied} from "@/modules/onboarding/auth/onboarding-auth";
import {transitionFileUrl} from "@/modules/onboarding/transition-attachments";
import {TransitionError} from "@/modules/onboarding/transition-workflow";
type Context={params:Promise<{id:string;attachmentId:string}>};
export async function GET(_request:Request,context:Context){try{
  const member=await getOnboardingMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
  const denied=await onboardingAccessDenied(member,"canView");if(denied)return denied;
  const {id,attachmentId}=await context.params;
  const response=NextResponse.redirect(await transitionFileUrl(member,id,attachmentId));response.headers.set("Cache-Control","private, no-store");return response;
}catch(error){if(error instanceof TransitionError)return NextResponse.json({error:error.message},{status:error.status});return NextResponse.json({error:"Não foi possível abrir o documento."},{status:500});}}
