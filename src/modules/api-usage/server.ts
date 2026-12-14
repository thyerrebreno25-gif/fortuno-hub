import {prisma} from "@/lib/prisma";
import {DEFAULT_AI_POLICY,aiDay,aiDayRange,openAIUsage,safeRateLimits,type AIProviderPolicy,type AIUsageScope} from "./model";
export async function aiProviderPolicy(organizationId:string):Promise<AIProviderPolicy>{
 const [row]=await prisma.$queryRaw<AIProviderPolicy[]>`SELECT provider,enabled,model,"dailyRequestLimit","fallbackToInternal","automaticSwitch",revision FROM "HubAIProvider" WHERE "organizationId"=${organizationId} AND provider='OPENAI'`;
 return row?{...row,provider:"OPENAI"}:{...DEFAULT_AI_POLICY};
}
async function reserve(scope:AIUsageScope,endpoint:string,model:string|null){
 const id=crypto.randomUUID(),range=aiDayRange(aiDay());
 await prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"ai-provider:"+scope.organizationId}))`;
  const [stored]=await tx.$queryRaw<AIProviderPolicy[]>`SELECT provider,enabled,model,"dailyRequestLimit","fallbackToInternal","automaticSwitch",revision FROM "HubAIProvider" WHERE "organizationId"=${scope.organizationId} AND provider='OPENAI'`;
  const policy=stored||DEFAULT_AI_POLICY;
  if(!policy.enabled&&scope.feature!=="CONNECTION_CHECK")throw new Error("OpenAI desativada em Configurações > APIs de IA. As consultas internas continuam disponíveis.");
  if(scope.feature!=="CONNECTION_CHECK"){
   const [usage]=await tx.$queryRaw<Array<{count:number}>>`SELECT ((SELECT COUNT(*) FROM "HubAIRequest" WHERE "organizationId"=${scope.organizationId} AND provider='OPENAI' AND feature<>'CONNECTION_CHECK' AND "startedAt">=${range.start} AND "startedAt"<${range.end}) + (SELECT COALESCE(SUM((m.metadata->'openAiUsage'->>'requests')::int),0) FROM "AssistantMessage" m JOIN "AssistantConversation" c ON c.id=m."conversationId" WHERE c."organizationId"=${scope.organizationId} AND m.role='ASSISTANT' AND m."createdAt">=${range.start} AND m."createdAt"<${range.end} AND m.metadata?'openAiUsage' AND COALESCE(m.metadata->>'centralUsageTracked','false')<>'true'))::int AS count`;
   if((usage?.count||0)>=policy.dailyRequestLimit)throw new Error("O limite diário de chamadas OpenAI definido no Hub foi atingido. As consultas internas continuam disponíveis.");
  }
  await tx.$executeRaw`INSERT INTO "HubAIRequest" (id,"organizationId","userId",provider,feature,model,endpoint) VALUES (${id},${scope.organizationId},${scope.userId||null},'OPENAI',${scope.feature},${model},${endpoint})`;
 });
 return id;
}
export async function openAIFetch(scope:AIUsageScope,path:string,init:RequestInit){
 if(!scope?.organizationId)throw new Error("Não foi possível identificar a organização para a consulta de IA.");
 if(!/^(responses|files|audio\/transcriptions|models\/[a-zA-Z0-9_.-]+)$/.test(path))throw new Error("Endpoint de IA não permitido.");
 let model:string|null=null;
 if(typeof init.body==="string"){try{const body=JSON.parse(init.body);model=typeof body.model==="string"?body.model:null;}catch{}}
 else if(init.body instanceof FormData){const value=init.body.get("model");model=typeof value==="string"?value:null;}
 const id=await reserve(scope,path.startsWith("models/")?"models":path,model),started=Date.now();
 try{
  const response=await fetch("https://api.openai.com/v1/"+path,init);
  const usage=openAIUsage(await response.clone().json().catch(()=>null));
  try{await prisma.$executeRaw`UPDATE "HubAIRequest" SET state=${response.ok?"SUCCESS":"FAILED"},"httpStatus"=${response.status},"requestId"=${response.headers.get("x-request-id")?.slice(0,200)||null},"finishedAt"=CURRENT_TIMESTAMP,"durationMs"=${Math.max(0,Date.now()-started)},"inputTokens"=${usage.inputTokens},"outputTokens"=${usage.outputTokens},"cachedInputTokens"=${usage.cachedInputTokens},"audioSeconds"=${usage.audioSeconds},model=COALESCE(${usage.model},model),limits=${JSON.stringify(safeRateLimits(response.headers))}::jsonb WHERE id=${id} AND "organizationId"=${scope.organizationId}`;}catch{console.warn("ai_usage_write_failed");}
  return response;
 }catch(error){
  try{await prisma.$executeRaw`UPDATE "HubAIRequest" SET state='NETWORK_ERROR',"finishedAt"=CURRENT_TIMESTAMP,"durationMs"=${Math.max(0,Date.now()-started)} WHERE id=${id} AND "organizationId"=${scope.organizationId}`;}catch{console.warn("ai_usage_write_failed");}
  throw error;
 }
}
