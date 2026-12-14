import {NextResponse} from "next/server";
import {getAssistantMember} from "@/modules/assistant/auth";
import {checkAssistantOpenAI} from "@/modules/assistant/connection";
export async function POST(){
 const member=await getAssistantMember();
 if(!member||!["MASTER","ADMIN"].includes(member.role))return NextResponse.json({error:"Somente a administração pode verificar a conexão da OpenAI."},{status:403});
 try{return NextResponse.json(await checkAssistantOpenAI({organizationId:member.organizationId,userId:member.userId,feature:"CONNECTION_CHECK"}),{headers:{"Cache-Control":"private, no-store"}});}
 catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Não foi possível verificar a conexão."},{status:503});}
}
