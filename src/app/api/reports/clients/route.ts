import {NextResponse} from "next/server";
import {z} from "zod";
import {getMemberForModule} from "@/modules/assistant/auth";
import {clientDemandReport,DemandReportError} from "@/modules/reports/client-demand-server";
import {brazilDay} from "@/modules/operations/analytics";
export const maxDuration=90;
const schema=z.object({from:z.string(),to:z.string(),clientId:z.string().max(100).optional(),operatorId:z.string().max(100).optional(),team:z.string().max(100).optional()});
export async function GET(request:Request){
 try{
  const member=await getMemberForModule("REPORTS");if(!member)return NextResponse.json({error:"Sessão inválida ou sem acesso a Relatórios."},{status:403});
  const params=Object.fromEntries(new URL(request.url).searchParams),today=brazilDay();
  const input=schema.parse({from:today.slice(0,7)+"-01",to:today,...params});
  return NextResponse.json(await clientDemandReport(member,input),{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return NextResponse.json({error:error instanceof DemandReportError?error.message:error instanceof z.ZodError?"Confira os filtros do relatório.":"Não foi possível consolidar os dados. Confira o período e tente novamente."},{status:error instanceof DemandReportError?error.status:error instanceof z.ZodError?400:500});}
}
