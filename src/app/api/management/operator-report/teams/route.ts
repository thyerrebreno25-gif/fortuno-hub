
import {NextResponse} from "next/server";
import {z} from "zod";
import {getMemberForModule} from "@/modules/assistant/auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {teamReportConfigs,saveTeamReportConfig} from "@/modules/management/team-report-delivery";
import {REPORT_TEAMS} from "@/modules/management/team-report-model";
export const runtime="nodejs";
export const maxDuration=60;
async function member(){
 const m=await getMemberForModule("MANAGEMENT");if(!m||!["MASTER","ADMIN"].includes(m.role))return null;
 const p=await getRolePermissions(m.organizationId,m.role);
 return p.MANAGEMENT.canView&&p.MANAGEMENT.canManage&&p.MANAGEMENT.canExport?m:null;
}
export async function GET(){
 const m=await member();if(!m)return NextResponse.json({error:"Sem permissão."},{status:403});
 try{return NextResponse.json({teams:await teamReportConfigs(m.organizationId)},{headers:{"Cache-Control":"private, no-store"}});}
 catch{return NextResponse.json({error:"Não foi possível consultar os envios por time."},{status:503});}
}
const schema=z.object({team:z.enum(REPORT_TEAMS),spaceName:z.string().regex(/^spaces\/[A-Za-z0-9_-]{1,200}$/),enabled:z.boolean()}).strict();
export async function PUT(request:Request){
 const m=await member();if(!m)return NextResponse.json({error:"Sem permissão."},{status:403});
 const parsed=schema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Selecione a equipe e um grupo válido."},{status:400});
 try{return NextResponse.json({teams:await saveTeamReportConfig({...parsed.data,organizationId:m.organizationId,userId:m.userId})});}
 catch{return NextResponse.json({error:"Não foi possível salvar. Confira o acesso ao grupo e use um destino diferente para cada time."},{status:503});}
}
