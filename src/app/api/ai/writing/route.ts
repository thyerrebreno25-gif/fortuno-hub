import {NextResponse} from "next/server";
import {ZodError} from "zod";
import {getMemberForModule} from "@/modules/assistant/auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {reviewRequestSchema} from "@/modules/ai/text-review-model";
import {reviewTextWithAI} from "@/modules/ai/text-review";
export const maxDuration=90;
export async function POST(request:Request){
 try{
  const input=reviewRequestSchema.parse(await request.json());
  const moduleCode=input.channel==="WHATSAPP"?"WHATSAPP":"SERVICE_CENTER";
  const member=await getMemberForModule(moduleCode);
  if(!member||member.role==="CLIENT")return NextResponse.json({error:"Sessão inválida ou acesso não autorizado."},{status:403});
  const permission=(await getRolePermissions(member.organizationId,member.role))[moduleCode];
  if(!permission.canEdit&&!permission.canCreate)return NextResponse.json({error:"Seu perfil não permite escrever neste canal."},{status:403});
  return NextResponse.json(await reviewTextWithAI(member.organizationId,member.userId,input),{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return NextResponse.json({error:error instanceof ZodError?error.issues[0]?.message||"Texto inválido.":error instanceof Error?error.message:"Não foi possível revisar o texto."},{status:error instanceof ZodError?400:503});}
}
