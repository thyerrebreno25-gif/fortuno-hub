import {NextResponse} from "next/server";
import type {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {getAuditMember} from "@/modules/audit/auth";
import {canUseAuditPilot,AUDIT_PILOT_READING_VERSION} from "@/modules/audit/pilot-policy";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {aiFingerprint,withAIArtifact} from "@/modules/ai/artifacts";
import {readAuditPilot,type PilotReading} from "@/modules/audit/server/pilot-reading";
import {analyzeAuditPilot,recheckAuditPilotReview} from "@/modules/audit/server/pilot-ai";
import type {PilotAIReview} from "@/modules/audit/pilot-model";
export const maxDuration=300;
const headers={"Cache-Control":"private, no-store"};
type Context={params:Promise<{id:string}>};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
async function access(id:string,write:boolean){
 const member=await getAuditMember();if(!member)return {error:NextResponse.json({error:"Sessão inválida."},{status:401})};
 if(member.role!=="MASTER")return {error:NextResponse.json({error:"Piloto reservado ao Master."},{status:403})};
 const permissions=await getRolePermissions(member.organizationId,member.role);if(!permissions.AUDIT.canView||write&&!permissions.AUDIT.canEdit)return {error:NextResponse.json({error:"Sem permissão para este piloto."},{status:403})};
 const audit=await prisma.audit.findFirst({where:{id,organizationId:member.organizationId},select:{id:true,clientId:true,status:true,periodStart:true,periodEnd:true,summary:true,client:{select:{id:true,document:true,organizationId:true,contaAzulConnection:{select:{active:true,status:true}}}},findings:{select:{id:true,title:true,description:true,ruleCode:true}}}});
 if(!audit||!canUseAuditPilot(member.role,audit.client))return {error:NextResponse.json({error:"Este cliente não está liberado para o piloto."},{status:403})};
 if(write&&audit.status==="COMPLETED")return {error:NextResponse.json({error:"Auditoria finalizada não pode receber uma nova análise."},{status:409})};
 return {member,audit};
}
async function snapshot(organizationId:string,key:unknown){
 if(typeof key!=="string"||!/^[a-f0-9]{64}$/.test(key))return null;
 const [row]=await prisma.$queryRaw<Array<{result:PilotReading}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${organizationId} AND kind='AUDIT_PILOT_READING' AND fingerprint=${key} AND status='READY' AND "expiresAt">NOW()`;
 return row?.result||null;
}
export async function GET(_request:Request,context:Context){
 const allowed=await access((await context.params).id,false);if(allowed.error)return allowed.error;
 const pilot=record(record(allowed.audit!.summary).pilot),reading=await snapshot(allowed.member!.organizationId,pilot.snapshotKey);
 const review=reading?.version===AUDIT_PILOT_READING_VERSION&&pilot.review?recheckAuditPilotReview(pilot.review as PilotAIReview,reading,allowed.audit!.findings):null;
 return NextResponse.json({reading:reading?.version===AUDIT_PILOT_READING_VERSION?reading:null,review},{headers});
}
export async function POST(request:Request,context:Context){
 const allowed=await access((await context.params).id,true);if(allowed.error)return allowed.error;
 const {audit,member}=allowed;if(!audit||!member)throw Error("Acesso indisponível.");
 const body=await request.json().catch(()=>({}));if(!["READ","ANALYZE"].includes(body.action))return NextResponse.json({error:"Escolha uma ação válida."},{status:400});
 if(record(audit.summary).source!=="CONTA_AZUL_API"||!audit.periodStart||!audit.periodEnd)return NextResponse.json({error:"Abra uma análise do Conta Azul com período registrado."},{status:400});
 if(!audit.client.contaAzulConnection?.active||audit.client.contaAzulConnection.status!=="CONNECTED")return NextResponse.json({error:"A conexão da HB Rodrigues precisa estar ativa."},{status:409});
 const summary=record(audit.summary),pilot=record(summary.pilot),start=audit.periodStart.toISOString().slice(0,10),end=audit.periodEnd.toISOString().slice(0,10);
 try{
  let reading:PilotReading|null=null,review:PilotAIReview|null=null,key=pilot.snapshotKey,cached=false;
  if(body.action==="READ"){
   const months=Number(record(summary.history).months||3);if(!Number.isInteger(months)||months<3||months>12)throw Error("Histórico da auditoria inválido.");
   key=aiFingerprint({v:AUDIT_PILOT_READING_VERSION,auditId:audit.id,clientId:audit.clientId,start,end,months,day:new Date().toISOString().slice(0,10)});
   const result=await withAIArtifact(member.organizationId,"AUDIT_PILOT_READING",key as string,()=>readAuditPilot(audit.clientId,start,end,months));reading=result.result;cached=result.cached;
   if(pilot.snapshotKey===key)review=(pilot.review||null) as PilotAIReview|null;
  }else{
   reading=await snapshot(member.organizationId,key);if(!reading||reading.version!==AUDIT_PILOT_READING_VERSION||reading.clientId!==audit.clientId||reading.start!==start||reading.end!==end||!reading.verified)throw Error("Confira a leitura completa deste cliente antes de utilizar a IA.");
   const fingerprint=aiFingerprint({v:AUDIT_PILOT_READING_VERSION,clientId:audit.clientId,hash:reading.hash,rules:audit.findings});
   const result=await withAIArtifact(member.organizationId,"AUDIT_PILOT_ANALYSIS",fingerprint,()=>analyzeAuditPilot({organizationId:member.organizationId,userId:member.userId},reading!,audit.findings));review=recheckAuditPilotReview(result.result,reading,audit.findings);cached=result.cached;
  }
  const result=await prisma.audit.updateMany({where:{id:audit.id,organizationId:member.organizationId,status:{not:"COMPLETED"}},data:{summary:{...summary,pilot:{version:AUDIT_PILOT_READING_VERSION,snapshotKey:key,readAt:reading.readAt,hash:reading.hash,verified:reading.verified,review}} as Prisma.InputJsonValue}});
  if(result.count!==1)return NextResponse.json({error:"A auditoria mudou durante a análise. Atualize a tela; os dados do piloto foram preservados."},{status:409});
  return NextResponse.json({reading,review,cached},{headers});
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Não foi possível concluir o piloto."},{status:502,headers});}
}
