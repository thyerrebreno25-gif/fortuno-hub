import {after,NextResponse} from "next/server";
import {getServiceCenterMember,getServiceCenterPermission} from "@/modules/atendimento/auth";
import {pollGmailConnections} from "@/modules/atendimento/gmail/sync";
export const maxDuration=240;
export async function POST(request:Request){
 const member=await getServiceCenterMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const permission=await getServiceCenterPermission(member.organizationId,member.role);if(!permission.canView)return NextResponse.json({error:"Sem permissão."},{status:403});
 const query=new URL(request.url).searchParams,force=query.get("force")==="1",wait=force||query.get("wait")==="1";
 if(wait){const result=await pollGmailConnections(member.organizationId,force,{currentOnly:true});if(!result.connections)return NextResponse.json({error:"Conecte uma conta Gmail primeiro."},{status:400});if(result.failed)return NextResponse.json({error:"Não foi possível concluir a consulta ao Gmail. Confira a conexão e tente novamente.",...result},{status:503});return NextResponse.json({...result,completed:!result.alreadyRunning&&!result.scheduled,...(result.scheduled?{message:"Recebimento programado. Nenhuma consulta ao Gmail será feita antes do horário definido."}:{})});}
 after(async()=>{await pollGmailConnections(member.organizationId,false);});return NextResponse.json({accepted:true},{status:202});
}
