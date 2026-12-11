import {NextResponse} from "next/server";
import {getMemberForModule} from "@/modules/assistant/auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {buildOperatorDayReport} from "@/modules/management/operator-report-server";
import {isReportTeam} from "@/modules/management/team-report-model";
import {createTeamReportImage} from "@/modules/management/team-report-image";
import {createOperatorReportImage,operatorImageName} from "@/modules/management/operator-report-image";
import {reportPeriod} from "@/modules/management/operator-report-model";
import {brazilDay} from "@/modules/operations/analytics";
import {filterOperatorReport} from "@/modules/management/operator-report-visual-model";
export const runtime="nodejs";
export const maxDuration=60;
export async function GET(request:Request){
  const member=await getMemberForModule("MANAGEMENT");
  if(!member||!["MASTER","ADMIN","MANAGER"].includes(member.role))return NextResponse.json({error:"Sem permissão para exportar relatórios."},{status:403});
  const permissions=await getRolePermissions(member.organizationId,member.role);
  if(!permissions.MANAGEMENT.canView||!permissions.MANAGEMENT.canExport)return NextResponse.json({error:"Sem permissão para exportar relatórios."},{status:403});
  const params=new URL(request.url).searchParams,kind=params.get('kind')==='SERVICE'?'SERVICE':'GENERAL',day=params.get('day')||undefined;
  try{if(kind==='GENERAL')reportPeriod(day);else if(day&&(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>brazilDay()))throw Error();}catch{return NextResponse.json({error:"Selecione uma data válida."},{status:400});}
  const team=params.get("team");
  if(team&&(!isReportTeam(team)||kind!=="SERVICE"||params.has("operator")))return NextResponse.json({error:"Selecione uma equipe válida para o resumo das 13h."},{status:400});
  try{
    const report=await buildOperatorDayReport(member,day,new Date(),kind),operator=params.get('operator');
    if(operator&&!report.rows.some(row=>row.userId===operator))return NextResponse.json({error:"Colaborador fora do escopo deste relatório."},{status:400});
    if(team&&!report.rows.some(row=>row.squad===team))return NextResponse.json({error:"Equipe fora do escopo deste relatório."},{status:400});
    const image=isReportTeam(team)?await createTeamReportImage(report,team):await createOperatorReportImage(filterOperatorReport(report,operator));
    return new Response(new Uint8Array(image),{headers:{'Content-Type':'image/png','Content-Disposition':`${params.get('inline')==='1'?'inline':'attachment'}; filename="${operatorImageName(report.day,kind)}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }catch(error){console.error('Erro ao gerar imagem do relatório:',error);return NextResponse.json({error:"Não foi possível gerar a imagem do relatório."},{status:503});}
}
