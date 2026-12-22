import {textAIKey} from "@/modules/api-usage/provider-config";
import {openAIFetch} from "@/modules/api-usage/server";
import {DEFAULT_AI_MODEL,type AIUsageScope} from "@/modules/api-usage/model";
import {openAIRequestError} from "@/modules/assistant/openai-errors";
export async function requestAIJSON(scope:AIUsageScope,instructions:string,data:unknown,schema:Record<string,unknown>,maxOutput=3000){
 const key=await textAIKey(scope.organizationId);if(!key)throw Error("A IA ainda não está configurada no Hub.");
 const response=await openAIFetch(scope,"responses",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},cache:"no-store",
 body:JSON.stringify({model:DEFAULT_AI_MODEL,store:false,reasoning:{effort:"none"},max_output_tokens:maxOutput,instructions,input:JSON.stringify(data),text:{format:{type:"json_schema",name:"hub_result",strict:true,schema}}}),
 signal:AbortSignal.timeout(60000)});
 const body=await response.json().catch(()=>({}));
 if(!response.ok||body.error)throw openAIRequestError(response.ok?500:response.status,body.error||body,response.headers);
 if(body.status!=="completed")throw Error("A IA não concluiu a resposta. Seu conteúdo original foi preservado.");
 const text=body.output_text||body.output?.filter((i:{type?:string})=>i.type==="message").flatMap((i:{content?:Array<{type?:string;text?:string}>})=>i.content||[]).filter((i:{type?:string})=>i.type==="output_text").map((i:{text?:string})=>i.text||"").join("");
 if(!text)throw Error("A IA não devolveu uma resposta válida.");
 try{return JSON.parse(text) as unknown;}catch{throw Error("A IA devolveu um formato inválido. Seu conteúdo original foi preservado.");}
}
