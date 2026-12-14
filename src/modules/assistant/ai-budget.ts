import { prisma } from "@/lib/prisma";
import type { AssistantMember } from "./auth";
export function assistantDailyLimit(){const n=Number(process.env.OPENAI_ASSISTANT_DAILY_REQUESTS||30);return Number.isFinite(n)?Math.max(1,Math.min(500,Math.floor(n))):30;}
export function assistantDayStart(now=new Date()){
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 return new Date(day+"T00:00:00-03:00");
}
export async function reserveAssistantAI(member:AssistantMember,messageId:string,contextClientId:string|null){
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"assistant-ai:"+member.organizationId+":"+member.userId}))`;
  const count=await tx.assistantMessage.count({where:{role:"USER",createdAt:{gte:assistantDayStart()},conversation:{organizationId:member.organizationId,userId:member.userId},metadata:{path:["aiReserved"],equals:true}}});
  if(count>=assistantDailyLimit())throw new Error("Seu limite diário de perguntas com IA foi atingido. As consultas diretas continuam disponíveis sem consumir créditos.");
  await tx.assistantMessage.update({where:{id:messageId},data:{metadata:{contextClientId,aiReserved:true}}});
 });
}
