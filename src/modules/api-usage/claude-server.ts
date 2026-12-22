import "server-only";
import {prisma} from "@/lib/prisma";
import {aiDay,aiDayRange,type AIUsageScope} from "./model";
import {claudeConfig,claudeHeaders,claudeKey} from "./provider-config";
import {claudeMessagesBody,claudeResponse} from "./claude-adapter";
import {claudeStandardCost} from "./claude-model";
const api="https://api.anthropic.com/v1/";
type Row=Record<string,unknown>;
export async function claudeFetch(scope:AIUsageScope,path:string,init:RequestInit,payload:Row|null){
 if(path!=="responses"&&path!=="files")throw Error("Esta operação não está habilitada na conexão Claude.");
 const config=await claudeConfig(scope.organizationId),key=claudeKey(config);if(!key||!config.enabled)throw Error("Conecte e ative o Claude em Configurações > APIs de IA.");
 await reserveClaude(scope,config.model,0,0,0,true);
 if(path==="responses"&&!config.modelAvailability.includes(config.model))throw Error("Confirme um modelo disponível para a chave do Claude.");
 const headers=claudeHeaders(key,config.workspaceId),message=path==="responses"?claudeMessagesBody(payload!,config.model):null;
 if(path==="files"){
  const form=init.body;if(!(form instanceof FormData)||!(form.get("file") instanceof Blob))throw Error("Anexo inválido para Claude.");
  const body=new FormData();const file=form.get("file") as File;body.append("file",file,file.name);
  // The same feature pause applies before any file leaves the Hub.
  return fetch(api+"files",{method:"POST",headers:{...headers,"anthropic-beta":"files-api-2025-04-14"},body,signal:init.signal,cache:"no-store",redirect:"error"});
 }
 const output=Number(message!.max_tokens);if(!Number.isInteger(output)||output<1||output>32000)throw Error("Limite de saída da IA inválido.");
 // Counts vision/document input using the provider tokenizer before reserving
 // paid capacity. No financial data or credential is stored in request logs.
 const countBody={...message};delete countBody.max_tokens;delete countBody.stream;delete countBody.service_tier;
 const counted=await fetch(api+"messages/count_tokens",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(countBody),signal:init.signal,cache:"no-store",redirect:"error"});
 const count=await counted.json().catch(()=>({}));if(!counted.ok||!Number.isSafeInteger(count.input_tokens)||count.input_tokens<0)throw Error("O Claude não confirmou a contagem de tokens. A geração foi bloqueada antes de consumir créditos.");
 const inputBound=count.input_tokens+4096,cost=claudeStandardCost(config.model,inputBound,output);if(cost===null)throw Error("Tarifa deste modelo Claude ainda não foi cadastrada no Hub.");
 const id=await reserveClaude(scope,config.model,inputBound,output,cost),started=Date.now();
 try{
  const response=await fetch(api+"messages",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(message),signal:init.signal,cache:"no-store",redirect:"error"}),raw=await response.json().catch(()=>({}));
  const converted=claudeResponse(raw),usage="claudeUsage" in converted?converted.claudeUsage:null,paid=usage?claudeStandardCost(config.model,usage.input,usage.output,usage.cached,usage.created):null;
  const responseId=typeof raw.id==="string"?raw.id:null;
  try{await prisma.$executeRaw`UPDATE "HubAIRequest" SET state=${response.ok?"SUCCESS":"FAILED"},"httpStatus"=${response.status},"requestId"=${response.headers.get("request-id")||null},"finishedAt"=NOW(),"durationMs"=${Date.now()-started},"inputTokens"=${usage?usage.input+usage.cached+usage.created:null},"outputTokens"=${usage?.output??null},"cachedInputTokens"=${usage?.cached??null},"standardCostUSD"=${paid},"responseId"=${responseId},limits=${JSON.stringify(Object.fromEntries([...response.headers].filter(([key])=>key.startsWith("anthropic-ratelimit-")||key==="retry-after")))}::jsonb WHERE id=${id} AND "organizationId"=${scope.organizationId}`;}catch{console.warn("ai_usage_write_failed");}
  return Response.json(converted,{status:response.status,headers:{"x-request-id":response.headers.get("request-id")||"","x-hub-ai-provider":"ANTHROPIC"}});
 }catch(error){await prisma.$executeRaw`UPDATE "HubAIRequest" SET state='NETWORK_ERROR',"finishedAt"=NOW(),"durationMs"=${Date.now()-started} WHERE id=${id} AND "organizationId"=${scope.organizationId}`.catch(()=>undefined);throw error;}
}
async function reserveClaude(scope:AIUsageScope,model:string,input:number,output:number,cost:number,upload=false){
 const range=aiDayRange(aiDay());
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"ai-provider:"+scope.organizationId}))`;
  const [global]=await tx.$queryRaw<Array<{enabled:boolean;disabledFeatures:string[];dailyRequestLimit:number}>>`SELECT enabled,"disabledFeatures","dailyRequestLimit" FROM "HubAIProvider" WHERE "organizationId"=${scope.organizationId} AND provider='OPENAI'`;
  if(!global?.enabled||global.disabledFeatures?.includes(scope.feature))throw Error("A IA desta funcionalidade está pausada em Configurações > APIs de IA.");
  const [config]=await tx.$queryRaw<Array<{enabled:boolean;model:string;dailyPaidTextLimitUSD:number|string}>>`SELECT enabled,model,"dailyPaidTextLimitUSD" FROM "HubAIProvider" WHERE "organizationId"=${scope.organizationId} AND provider='ANTHROPIC'`;
  if(!config?.enabled||config.model!==model)throw Error("A configuração do Claude mudou. Atualize antes de tentar novamente.");
  if(upload)return null;
  const [used]=await tx.$queryRaw<Array<{requests:number;paid:string}>>`SELECT COUNT(*) FILTER(WHERE feature<>'CONNECTION_CHECK')::int AS requests,COALESCE(SUM(COALESCE("standardCostUSD","reservedUSD")) FILTER(WHERE provider='ANTHROPIC'),0)::text AS paid FROM "HubAIRequest" WHERE "organizationId"=${scope.organizationId} AND "startedAt">=${range.start} AND "startedAt"<${range.end}`;
  if((used?.requests||0)>=global.dailyRequestLimit)throw Error("O limite diário de chamadas IA do Hub foi atingido.");
  const limit=Number(config.dailyPaidTextLimitUSD);if(!Number.isFinite(limit)||limit<=0||Number(used?.paid||0)+cost>limit)throw Error("O teto diário de créditos do Claude não comporta esta chamada. Ajuste a liberação em Configurações > APIs de IA.");
  const id=crypto.randomUUID();await tx.$executeRaw`INSERT INTO "HubAIRequest" (id,"organizationId","userId",provider,feature,model,endpoint,"billingRoute","reservedTokens","reservedUSD") VALUES (${id},${scope.organizationId},${scope.userId||null},'ANTHROPIC',${scope.feature},${model},'messages','PAID',${input+output},${cost})`;return id;
 });
}
