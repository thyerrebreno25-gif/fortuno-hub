import {NextResponse} from "next/server";
import {z} from "zod";
import {getSettingsMember} from "@/modules/settings/server/settings-auth";
import {memberHandoffOptions,handoffMemberWork,MemberHandoffError} from "@/modules/settings/server/member-handoff";
import {memberHandoffInput} from "@/modules/settings/member-handoff-model";
const headers={"Cache-Control":"private, no-store"};
const input=memberHandoffInput.extend({sourceUserId:z.string().min(1).max(100)}).strict();
const failure=(error:unknown)=>NextResponse.json({error:error instanceof MemberHandoffError?error.message:"Não foi possível conferir ou transferir a carteira."},{status:error instanceof MemberHandoffError?error.status:500,headers});
export async function GET(request:Request){try{
 const current=await getSettingsMember();if(!current)return NextResponse.json({error:"Sessão inválida."},{status:401,headers});
 const id=new URL(request.url).searchParams.get("sourceUserId");if(id&&id.length>100)return NextResponse.json({error:"Origem inválida."},{status:400,headers});
 return NextResponse.json(await memberHandoffOptions(current,id||undefined),{headers});
}catch(error){return failure(error);}}
export async function POST(request:Request){try{
 const current=await getSettingsMember();if(!current)return NextResponse.json({error:"Sessão inválida."},{status:401,headers});
 const body=input.safeParse(await request.json().catch(()=>null));if(!body.success)return NextResponse.json({error:"Confira a origem, o novo responsável e a prévia da transferência."},{status:400,headers});
 return NextResponse.json({transfer:await handoffMemberWork(current,body.data.sourceUserId,body.data)},{headers});
}catch(error){return failure(error);}}
