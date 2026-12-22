import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getAuditMember,canSuperviseAudit,isAuditAdministrator} from "@/modules/audit/auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
export async function POST(_request:Request,context:{params:Promise<{id:string}>}){
 const member=await getAuditMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const permissions=await getRolePermissions(member.organizationId,member.role);
 if(!canSuperviseAudit(member.role,member.isTeamLeader)||!permissions.AUDIT.canView||!permissions.AUDIT.canEdit)return NextResponse.json({error:"Sem permissão."},{status:403});
 const audit=await prisma.audit.findFirst({where:{id:(await context.params).id,organizationId:member.organizationId,...(!isAuditAdministrator(member.role)?{supervisorId:member.userId}:{})},select:{id:true}});
 if(!audit)return NextResponse.json({error:"Auditoria não encontrada."},{status:404});
 return NextResponse.json({error:"A revalidação por títulos foi substituída. Inicie uma nova auditoria com o Extrato de Movimentações original para comparar os registros exatos; o histórico anterior fica preservado."},{status:409,headers:{"Cache-Control":"private, no-store"}});
}