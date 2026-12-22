import {openAISharedBudget} from "./budget";
import {selectedTextProvider} from "./provider-config";
import {prisma} from "@/lib/prisma";
import {DEFAULT_AI_POLICY,aiDay,aiDayRange,openAIUsage,safeRateLimits,chooseAIRoute,estimatedTokenUSD,type AIProviderPolicy,type AIUsageScope} from "./model";
export async function aiProviderPolicy(organizationId:string):Promise<AIProviderPolicy>{
 const [row]=await prisma.$queryRaw<AIProviderPolicy[]>`SELECT "selectedProvider",provider,enabled,model,"dailyRequestLimit","fallbackToInternal","automaticSwitch",revision,"disabledFeatures","complimentaryModel","modelAvailability","modelsCheckedAt","complimentaryEnabled","paidFallbackEnabled","dailyPaidTextLimitUSD","offerConfirmedAt" FROM "HubAIProvider" WHERE "organizationId"=${organizationId} AND provider='OPENAI'`;
 return row?{...DEFAULT_AI_POLICY,...row,provider:"OPENAI"}:{...DEFAULT_AI_POLICY,disabledFeatures:[]};
}
type Payload=Record<string,unknown>;
export function responseInputBound(payload:Payload,previousTokens=0){
 const bytes=Buffer.byteLength(JSON.stringify(payload),"utf8");
 const fileInput=/"type"\s*:\s*"input_(?:image|file)"/.test(JSON.stringify(payload.input));
 return Math.max(fileInput?1100000:0,bytes+4096+previousTokens);
}
async function reserve(scope:AIUsageScope,endpoint:string,requestedModel:string|null,payload:Payload|null){
 const id=crypto.randomUUID(),range=aiDayRange(aiDay());
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ai-provider:OPENAI'))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"ai-provider:"+scope.organizationId}))`;
  const [stored]=await tx.$queryRaw<AIProviderPolicy[]>`SELECT provider,enabled,model,"dailyRequestLimit","fallbackToInternal","automaticSwitch",revision,"disabledFeatures","complimentaryModel","modelAvailability","modelsCheckedAt","complimentaryEnabled","paidFallbackEnabled","dailyPaidTextLimitUSD" FROM "HubAIProvider" WHERE "organizationId"=${scope.organizationId} AND provider='OPENAI'`;
  const policy={...DEFAULT_AI_POLICY,...stored};
  if(!policy.enabled&&scope.feature!=="CONNECTION_CHECK")throw new Error("OpenAI desativada em Configurações > APIs de IA. As consultas internas continuam disponíveis.");
  if(policy.disabledFeatures?.includes(scope.feature))throw Error("A IA desta funcionalidade está pausada em Configurações > APIs de IA. Reative-a para liberar novas consultas.");
  if(scope.feature!=="CONNECTION_CHECK"){
   const [usage]=await tx.$queryRaw<Array<{count:number}>>`SELECT ((SELECT COUNT(*) FROM "HubAIRequest" WHERE "organizationId"=${scope.organizationId} AND feature<>'CONNECTION_CHECK' AND "startedAt">=${range.start} AND "startedAt"<${range.end}) + (SELECT COALESCE(SUM((m.metadata->'openAiUsage'->>'requests')::int),0) FROM "AssistantMessage" m JOIN "AssistantConversation" c ON c.id=m."conversationId" WHERE c."organizationId"=${scope.organizationId} AND m.role='ASSISTANT' AND m."createdAt">=${range.start} AND m."createdAt"<${range.end} AND m.metadata?'openAiUsage' AND COALESCE(m.metadata->>'centralUsageTracked','false')<>'true'))::int AS count`;
   if((usage?.count||0)>=policy.dailyRequestLimit)throw new Error("O limite diário de chamadas OpenAI definido no Hub foi atingido. As consultas internas continuam disponíveis.");
  }
  if(scope.feature==="EMAIL_ROUTING"){
   const [daily]=await tx.$queryRaw<Array<{count:number}>>`SELECT COUNT(*)::int AS count FROM "HubAIRequest" WHERE "organizationId"=${scope.organizationId} AND feature='EMAIL_ROUTING' AND "startedAt">=${range.start} AND "startedAt"<${range.end}`;
   if((daily?.count||0)>=100)throw Error("Limite diário de apoio da IA à distribuição atingido. As regras internas continuam ativas.");
  }
  let model=requestedModel,billingRoute=scope.feature==="CONNECTION_CHECK"?"DIAGNOSTIC":endpoint==="files"?"UPLOAD":"AUDIO_NOT_INCLUDED",group:string|null=null,reservedTokens=0,reservedUSD=0;
  if(endpoint==="responses"&&payload){
   if(policy.complimentaryEnabled&&/\b(?:senha|password|api[_ -]?key|access[_ -]?token|refresh[_ -]?token)\s*[:=]\s*\S+/i.test(JSON.stringify(payload).replace(/[\\"]/g,"")))throw Error("Conteúdo com credenciais deve permanecer na consulta interna; não foi enviado à IA compartilhada.");
   const used=await openAISharedBudget(tx);
   let previous=0;
   if(typeof payload.previous_response_id==="string"){
    const [row]=await tx.$queryRaw<Array<{contextTokens:number|null;reservedTokens:number}>>`SELECT "contextTokens","reservedTokens" FROM "HubAIRequest" WHERE "organizationId"=${scope.organizationId} AND "responseId"=${payload.previous_response_id} ORDER BY "startedAt" DESC LIMIT 1`;
    if(!row)throw Error("Não foi possível reservar o contexto anterior da IA. Inicie uma nova pergunta.");
    previous=Number(row.contextTokens??row.reservedTokens);
   }
   const output=typeof payload.max_output_tokens==="number"?payload.max_output_tokens:4000;
   if(!Number.isInteger(output)||output<1||output>32000)throw Error("Limite de saída da IA inválido.");
   const route=chooseAIRoute(policy,used,responseInputBound(payload,previous),output);
   ({model,billingRoute,group,reservedTokens,reservedUSD}=route);
  }
  await tx.$executeRaw`INSERT INTO "HubAIRequest" (id,"organizationId","userId",provider,feature,model,endpoint,"billingRoute","complimentaryGroup","reservedTokens","reservedUSD") VALUES (${id},${scope.organizationId},${scope.userId||null},'OPENAI',${scope.feature},${model},${endpoint},${billingRoute},${group},${reservedTokens},${reservedUSD})`;
  return {id,model};
 });
}
export async function openAIFetch(scope:AIUsageScope,path:string,init:RequestInit){
 if(!scope?.organizationId)throw new Error("Não foi possível identificar a organização para a consulta de IA.");
 if(!/^(responses|files|audio\/transcriptions|models(?:\/[a-zA-Z0-9_.-]+)?)$/.test(path))throw new Error("Endpoint de IA não permitido.");
 let model:string|null=path.startsWith("models/")?path.slice(7):null,payload:Payload|null=null;
 if(typeof init.body==="string"){try{payload=JSON.parse(init.body);model=typeof payload?.model==="string"?payload.model:null;}catch{}}
 else if(init.body instanceof FormData){const value=init.body.get("model");model=typeof value==="string"?value:null;}
 if(path==="responses"&&(!payload||typeof payload!=="object"||Array.isArray(payload)))throw Error("Informe um corpo JSON válido para reservar os tokens da IA.");
 if(path==="audio/transcriptions")throw Error("Transcrição de áudio usa cobrança separada e está bloqueada no modo sem uso pago.");
 if(path==="responses"&&payload&&Array.isArray(payload.tools)&&payload.tools.some(tool=>!tool||typeof tool!=="object"||(tool as Record<string,unknown>).type!=="function"))throw Error("Este recurso da IA tem cobrança separada e está bloqueado no modo sem uso pago.");
 if(["responses","files"].includes(path)&&(scope.provider||await selectedTextProvider(scope.organizationId))==="ANTHROPIC"){
  const {claudeFetch}=await import("./claude-server");return claudeFetch(scope,path,init,payload);
 }
 const reservation=await reserve(scope,path==="models"||path.startsWith("models/")?"models":path,model,payload),started=Date.now();
 if(path==="responses"&&payload)init={...init,body:JSON.stringify({...payload,model:reservation.model,service_tier:"default"})};
 try{
  const response=await fetch("https://api.openai.com/v1/"+path,init);
  const body=await response.clone().json().catch(()=>null),usage=openAIUsage(body),cost=estimatedTokenUSD(usage.model||reservation.model,usage.inputTokens,usage.outputTokens,usage.cachedInputTokens);
  const contextTokens=usage.inputTokens!==null&&usage.outputTokens!==null?usage.inputTokens+usage.outputTokens:null;
  const responseId=path==="responses"&&typeof body?.id==="string"?body.id.slice(0,200):null;
  try{await prisma.$executeRaw`UPDATE "HubAIRequest" SET state=${response.ok?"SUCCESS":"FAILED"},"httpStatus"=${response.status},"requestId"=${response.headers.get("x-request-id")?.slice(0,200)||null},"finishedAt"=CURRENT_TIMESTAMP,"durationMs"=${Math.max(0,Date.now()-started)},"inputTokens"=${usage.inputTokens},"outputTokens"=${usage.outputTokens},"cachedInputTokens"=${usage.cachedInputTokens},"audioSeconds"=${usage.audioSeconds},model=COALESCE(${usage.model},model),"standardCostUSD"=${cost},"contextTokens"=${contextTokens},"responseId"=${responseId},limits=${JSON.stringify(safeRateLimits(response.headers))}::jsonb WHERE id=${reservation.id} AND "organizationId"=${scope.organizationId}`;}catch{console.warn("ai_usage_write_failed");}
  return response;
 }catch(error){
  try{await prisma.$executeRaw`UPDATE "HubAIRequest" SET state='NETWORK_ERROR',"finishedAt"=CURRENT_TIMESTAMP,"durationMs"=${Math.max(0,Date.now()-started)} WHERE id=${reservation.id} AND "organizationId"=${scope.organizationId}`;}catch{console.warn("ai_usage_write_failed");}
  throw error;
 }
}
