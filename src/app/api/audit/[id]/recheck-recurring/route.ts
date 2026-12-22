import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
import {getAuditMember,canSuperviseAudit,isAuditAdministrator} from "@/modules/audit/auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {analyzeFinancialHistory} from "@/modules/audit/financial-history-engine";
import type {PilotReading} from "@/modules/audit/server/pilot-reading";
import {AuditConflict,lockAudit} from "@/modules/audit/server/workflow";
const headers={"Cache-Control":"private, no-store"};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export async function POST(_request:Request,context:{params:Promise<{id:string}>}){
 const member=await getAuditMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401,headers});
 const permissions=await getRolePermissions(member.organizationId,member.role);
 if(!canSuperviseAudit(member.role,member.isTeamLeader)||!permissions.AUDIT.canView||!permissions.AUDIT.canEdit)return NextResponse.json({error:"Sem permissão para revalidar esta auditoria."},{status:403,headers});
 const {id}=await context.params;
 try{
  const result=await prisma.$transaction(async tx=>{
   const audit=await tx.audit.findFirst({where:{id,organizationId:member.organizationId,...(!isAuditAdministrator(member.role)?{supervisorId:member.userId}:{})},include:{findings:{where:{source:"AUTOMATIC",ruleCode:"CA_MISSING_RECURRING",status:"IDENTIFIED",operatorId:null}}}});
   if(!audit)throw new AuditConflict("Auditoria não encontrada ou fora da sua carteira.");
   await lockAudit(tx,id,member.organizationId);
   const [item]=await tx.$queryRaw<Array<{reading:PilotReading}>>`SELECT i.reading FROM "AuditBatchItem" i JOIN "AuditBatch" b ON b.id=i."batchId" WHERE i."auditId"=${id} AND b."organizationId"=${member.organizationId} ORDER BY i."createdAt" DESC LIMIT 1`;
   const reading=item?.reading;
   if(!reading?.verified||reading.basis!=="vencimento"||reading.clientId!==audit.clientId||reading.start!==audit.periodStart?.toISOString().slice(0,10)||reading.end!==audit.periodEnd?.toISOString().slice(0,10))throw new AuditConflict("Esta auditoria não tem uma base integral salva compatível. Faça uma nova leitura do cliente.");
   const checked=analyzeFinancialHistory({history:reading.rows.filter(r=>r.period==="HISTORY"),current:reading.rows.filter(r=>r.period==="CURRENT"),historyStart:reading.history.start,historyEnd:reading.history.end,periodStart:reading.start,periodEnd:reading.end,today:reading.readAt.slice(0,10)});
   const remaining=checked.findings.filter(f=>f.ruleCode==="CA_MISSING_RECURRING");
   let dismissed=0,updated=0;
   for(const finding of audit.findings){
    const replacement=remaining.find(f=>f.flow===finding.flow&&f.subject===finding.subject&&f.competence===finding.competence);
    const note=replacement?"Recorrência revalidada sobre a base integral original. O alerta se limita a títulos por vencimento no recorte; não comprova falta de pagamento.":"Alerta anterior não sustentado após o cruzamento da base integral: observações e datas na descrição não criam outra obrigação; documentos variáveis não confirmam mensalidade. Nenhuma correção financeira deve ser feita com base neste alerta.";
    await tx.auditFinding.update({where:{id:finding.id},data:replacement?{title:replacement.title,description:replacement.description,evidence:replacement.evidence as Prisma.InputJsonValue}:{status:"DISMISSED"}});
    await tx.auditInteraction.create({data:{findingId:finding.id,userId:member.userId,action:"RECHECK_RECURRING",note,metadata:{previousTitle:finding.title,previousDescription:finding.description,previousEvidence:finding.evidence,sourceReadAt:reading.readAt,periodStart:reading.start,periodEnd:reading.end,version:2} as Prisma.InputJsonValue}});
    if(replacement)updated++;else dismissed++;
   }
   await tx.audit.update({where:{id},data:{summary:{...record(audit.summary),recurringRecheck:{version:2,checkedAt:new Date().toISOString(),sourceReadAt:reading.readAt,dismissed,updated,usesOriginalSnapshot:true}} as Prisma.InputJsonValue}});
   return {dismissed,updated,sourceReadAt:reading.readAt,message:`Recorrências revalidadas: ${dismissed} alerta(s) sem sustentação descartado(s), ${updated} mantido(s) para conferência. Histórico preservado; sem nova chamada à IA.`};
  },{timeout:20000});
  return NextResponse.json(result,{headers});
 }catch(error){if(error instanceof AuditConflict)return NextResponse.json({error:error.message},{status:409,headers});throw error;}
}
