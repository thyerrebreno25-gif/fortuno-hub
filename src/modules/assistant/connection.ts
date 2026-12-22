import {selectedTextProvider,claudeConfig,claudeKey,claudeHeaders} from "@/modules/api-usage/provider-config";
import {aiProviderPolicy,openAIFetch} from "@/modules/api-usage/server";
import {DEFAULT_AI_MODEL,selectComplimentaryModel,type AIUsageScope} from "@/modules/api-usage/model";
import {prisma} from "@/lib/prisma";
import {openAIRequestError} from "./openai-errors";
export async function checkAssistantOpenAI(scope:AIUsageScope){
 if(await selectedTextProvider(scope.organizationId)==="ANTHROPIC"){
  const config=await claudeConfig(scope.organizationId),key=claudeKey(config);if(!key||!config.enabled)throw Error("A chave do Claude ainda não está configurada e ativa.");
  const response=await fetch("https://api.anthropic.com/v1/models?limit=1000",{headers:claudeHeaders(key,config.workspaceId),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)}),body=await response.json().catch(()=>({}));
  if(!response.ok||!Array.isArray(body.data)||!body.data.some((m:{id?:string})=>m.id===config.model))throw Error("O Claude não confirmou o modelo selecionado. Revalide a chave em Configurações > APIs de IA.");
  return {configured:true,apiReachable:true,modelAvailable:true,model:config.model,complimentaryModel:null,availableModels:config.modelAvailability,billingVerified:false,message:"Claude conectado. Modelo confirmado: "+config.model+". Consulta sem geração de texto; saldo e créditos são definidos no console da Anthropic."};
 }

 const key=process.env.OPENAI_API_KEY?.trim(),policy=await aiProviderPolicy(scope.organizationId);
 if(!key)throw new Error("A chave da OpenAI ainda não está configurada no ambiente do Hub.");
 const response=await openAIFetch({...scope,feature:"CONNECTION_CHECK"},"models",{headers:{Authorization:"Bearer "+key},cache:"no-store",signal:AbortSignal.timeout(10000)});
 const body=await response.json().catch(()=>({})) as {data?:Array<{id?:string}>;error?:{code?:string;type?:string;message?:string}};
 if(!response.ok)throw openAIRequestError(response.status,body.error,response.headers);
 if(!Array.isArray(body.data))throw new Error("A OpenAI não confirmou o catálogo de modelos desta chave.");
 const ids=body.data.flatMap(row=>typeof row.id==="string"?[row.id]:[]);
 const rejected=await prisma.$queryRaw<Array<{model:string}>>`SELECT DISTINCT model FROM "HubAIRequest" WHERE "organizationId"=${scope.organizationId} AND endpoint='responses' AND "httpStatus" IN (403,404) AND "startedAt">CURRENT_TIMESTAMP-INTERVAL '1 day' AND model IS NOT NULL`;
 const confirmed=ids.filter(id=>!rejected.some(row=>id===row.model||id.startsWith(row.model+"-")||row.model.startsWith(id+"-")));
 const complimentaryModel=selectComplimentaryModel(confirmed),eligible=confirmed.filter(id=>/^gpt-(?:6-luna|5[.]6-terra|5[.]4-mini)(?:-|$)/.test(id)).slice(0,30);
 await prisma.$executeRaw`UPDATE "HubAIProvider" SET "complimentaryModel"=${complimentaryModel},"modelAvailability"=${JSON.stringify(eligible)}::jsonb,"modelsCheckedAt"=CURRENT_TIMESTAMP,revision=revision+1,"updatedAt"=CURRENT_TIMESTAMP WHERE "organizationId"=${scope.organizationId} AND provider='OPENAI'`;
 const model=policy.model||DEFAULT_AI_MODEL;
 if(!ids.includes(model))throw new Error("O modelo principal "+model+" não aparece no catálogo liberado para esta chave. Confira o projeto OpenAI.");
 return {configured:true,apiReachable:true,modelAvailable:true,model,complimentaryModel,availableModels:eligible,billingVerified:false,message:"Catálogo da chave confirmado. Modelo de alternativa: "+model+". "+(complimentaryModel?"Modelo principal da cota maior: "+complimentaryModel+".":"Nenhum modelo atual da cota maior foi confirmado; será usada a cota do GPT-6 Luna e o fallback autorizado.")+" Consulta sem geração de texto; o faturamento confirma os benefícios."};
}
