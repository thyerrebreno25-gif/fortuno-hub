import {NextResponse} from "next/server";
import {getAuditMember} from "@/modules/audit/auth";
import {auditBatchClients,requireBatchPermission} from "@/modules/audit/server/batch-access";
import {testContaAzulMcp} from "@/modules/conta-azul/mcp";
export const maxDuration=120;
export async function POST(request:Request){
 const member=await getAuditMember();try{await requireBatchPermission(member);}catch{return NextResponse.json({error:"Sem acesso ao teste de conexão MCP."},{status:403});}if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const body=await request.json().catch(()=>null),id=typeof body?.clientId==="string"?body.clientId:"";
 const client=(await auditBatchClients(member)).find(c=>c.id===id);if(!client||!client.contaAzulConnection?.active||client.contaAzulConnection.status!=="CONNECTED")return NextResponse.json({error:"Selecione uma empresa conectada da sua carteira."},{status:400});
 try{return NextResponse.json(await testContaAzulMcp(id),{headers:{"Cache-Control":"private, no-store"}});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Não foi possível validar o MCP."},{status:502,headers:{"Cache-Control":"private, no-store"}});}
}
