import {NextResponse} from "next/server";
import {getOperationMember} from "@/modules/operations/auth";
import {AdHocError,changeAdHocTimer,getAdHocDay,getAdHocSummary} from "@/modules/operations/ad-hoc-server";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request){
 const member=await getOperationMember();if(!member)return NextResponse.json({error:"Sem acesso à gestão de tarefas."},{status:403});
 try{const params=new URL(request.url).searchParams;if(params.get("summary")==="1")return NextResponse.json(await getAdHocSummary(member,params.get("from")||"",params.get("to")||""),{headers});return NextResponse.json(await getAdHocDay(member),{headers});}
 catch(error){return NextResponse.json({error:error instanceof AdHocError?error.message:"Não foi possível consultar os apontamentos avulsos."},{status:error instanceof AdHocError?error.status:500});}
}
export async function POST(request:Request){
 const member=await getOperationMember();if(!member)return NextResponse.json({error:"Sem acesso à gestão de tarefas."},{status:403});
 const body=await request.json().catch(()=>null);
 if(!body||typeof body.clientId!=="string"||!body.clientId||body.clientId.length>100||!["start","stop"].includes(body.action))return NextResponse.json({error:"Selecione um cliente e uma ação válida."},{status:400});
 try{return NextResponse.json(await changeAdHocTimer(member,body.clientId,body.action),{headers});}
 catch(error){return NextResponse.json({error:error instanceof AdHocError?error.message:"Não foi possível salvar o cronômetro. Tente novamente."},{status:error instanceof AdHocError?error.status:500});}
}
