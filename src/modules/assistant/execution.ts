import {isQueryContinuation} from "./query-context";
import {planAssistantRequest} from "./request-plan";
import {internalText} from "./internal-plan";
import {hubFollowUp,notionFollowUp} from "./conversation";
export type AssistantMode="INTERNAL"|"AUTO"|"AI";
export function assistantExecution(mode:AssistantMode,prompt:string,history:Array<{role:string;metadata?:unknown}>,clientId?:string|null,hasFiles=false){
 if(mode==="INTERNAL"||hasFiles)return "INTERNAL";
 const notion=notionFollowUp(prompt,history,clientId),plan=planAssistantRequest(notion);
 // Credential-bearing sources stay in the private reader in every mode.
 if(mode==="AI")return "AI";
 if(!clientId&&["POSITION","OVERVIEW","CATALOG","REPORT","NOTION"].includes(plan.kind))return "AI";
 if(plan.kind==="NOTION")return "INTERNAL";
 if(plan.kind==="GREETING"||isQueryContinuation(prompt,history))return "AI";
 if(plan.kind==="HELP")return /^(?:como (?:importar|anexar|cadastrar)|onde (?:fica|esta))\b/.test(internalText(prompt))?"INTERNAL":"AI";
 if(["LEARNING","WORKFLOW","POSITION","OVERVIEW"].includes(plan.kind)||hubFollowUp(prompt,history,clientId))return "INTERNAL";
 const text=internalText(prompt);
 if(plan.kind==="HUB"&&text.length<140&&/^(?:quais|quantas|quantos|quantidade|total|liste)\b/.test(text)&&!/\b(?:compare|comparar|explique|analise|relacione|porque|por que|tambem)\b/.test(text))return "INTERNAL";
 return "AI";
}
