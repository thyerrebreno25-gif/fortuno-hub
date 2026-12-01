import {NextResponse} from "next/server";
import {z} from "zod";
import {getSettingsMember} from "@/modules/settings/server/settings-auth";
import {setMemberActive,MemberStatusError} from "@/modules/settings/server/member-status";
const input=z.object({active:z.boolean(),expectedActive:z.boolean()}).strict();
export async function PATCH(request:Request,context:{params:Promise<{id:string}>}){
 try{
  const current=await getSettingsMember();if(!current)return NextResponse.json({error:"Sessão inválida."},{status:401});
  const body=input.safeParse(await request.json().catch(()=>null));if(!body.success)return NextResponse.json({error:"Informe se o colaborador deve ficar ativo ou inativo."},{status:400});
  const {id}=await context.params;return NextResponse.json(await setMemberActive(current,id,body.data.active,body.data.expectedActive));
 }catch(error){return NextResponse.json({error:error instanceof MemberStatusError?error.message:"Não foi possível atualizar o acesso. Tente novamente."},{status:error instanceof MemberStatusError?error.status:500});}
}
