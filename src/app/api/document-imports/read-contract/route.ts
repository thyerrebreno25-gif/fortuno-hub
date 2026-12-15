import {NextResponse} from "next/server";
import {ZodError} from "zod";
import {importAccess,authorizedCompany} from "@/modules/document-imports/server";
import {contractReadingInput} from "@/modules/document-imports/contract-reading";
import {readContractWithAI} from "@/modules/document-imports/contract-reading-server";
export const maxDuration=90;
export async function POST(request:Request){
 try{
  const access=await importAccess("CONTRACT");
  if(!access||!access.permission.canView||!access.permission.canImport||!access.permission.canCreate)return NextResponse.json({error:"Seu perfil não permite importar contratos."},{status:403});
  if(Number(request.headers.get("content-length")||0)>1500000)return NextResponse.json({error:"Texto do contrato muito extenso."},{status:413});
  const raw=await request.text();if(raw.length>1200000)return NextResponse.json({error:"Texto do contrato muito extenso."},{status:413});
  let body;try{body=JSON.parse(raw);}catch{return NextResponse.json({error:"Dados de leitura inválidos."},{status:400});}
  const input=contractReadingInput.parse(body);
  if(!await authorizedCompany(access.member.organizationId,input.clientId))return NextResponse.json({error:"Empresa não encontrada."},{status:404});
  return NextResponse.json({review:await readContractWithAI(access.member.organizationId,access.member.userId,input)},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return NextResponse.json({error:error instanceof ZodError?error.issues[0]?.message||"Confira os dados de leitura.":error instanceof Error?error.message:"Não foi possível interpretar o contrato com IA. O original foi preservado."},{status:error instanceof ZodError?400:503});}
}
