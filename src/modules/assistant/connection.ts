import {aiProviderPolicy,openAIFetch} from "@/modules/api-usage/server";
import {COMPLIMENTARY_MODEL,type AIUsageScope} from "@/modules/api-usage/model";
import {openAIRequestError} from "./openai-errors";
export async function checkAssistantOpenAI(scope:AIUsageScope){
 const key=process.env.OPENAI_API_KEY?.trim(),policy=await aiProviderPolicy(scope.organizationId),model=policy.complimentaryEnabled?COMPLIMENTARY_MODEL:policy.model;
 if(!key)throw new Error("A chave da OpenAI ainda não está configurada no ambiente do Hub.");
 const response=await openAIFetch(scope,"models/"+encodeURIComponent(model),{headers:{Authorization:"Bearer "+key},cache:"no-store",signal:AbortSignal.timeout(10000)});
 const body=await response.json().catch(()=>({})) as {id?:string;error?:{code?:string;type?:string;message?:string}};
 if(!response.ok)throw openAIRequestError(response.status,body.error,response.headers);
 if(body.id!==model)throw new Error("A OpenAI não confirmou o modelo configurado.");
 return {configured:true,apiReachable:true,modelAvailable:true,model,billingVerified:false,message:"Chave e acesso ao modelo confirmados, sem gerar resposta nem consumir tokens. O saldo e o limite de gastos serão confirmados pela OpenAI na primeira pergunta que usar IA."};
}
