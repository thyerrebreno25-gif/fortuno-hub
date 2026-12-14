import {z} from "zod";
export const emailAIRouteSchema=z.object({clientId:z.string().nullable(),area:z.enum(["ACCOUNTS_PAYABLE","ACCOUNTS_RECEIVABLE","GENERAL","UNKNOWN"]),confidence:z.number().min(0).max(100),evidence:z.string().max(600)});
export type AIClient={id:string;name:string;document:string|null;serviceAliases:string|null;operationalEmail:string|null;operationalEmailCc:string|null};
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
export function routingEvidence(client:AIClient,all:AIClient[],text:string){
 const n=" "+normalize(text)+" ";
 const names=[client.name,...(client.serviceAliases||"").split(/[,;\n]/)].map(normalize).filter(s=>s.length>=5);
 const unique=names.filter(name=>all.filter(c=>[c.name,...(c.serviceAliases||"").split(/[,;\n]/)].map(normalize).includes(name)).length===1);
 const emails=[client.operationalEmail,...(client.operationalEmailCc||"").split(/[,;\n]/)].filter((e):e is string=>Boolean(e)).map(normalize);
 const uniqueEmails=emails.filter(email=>all.filter(c=>[c.operationalEmail,...(c.operationalEmailCc||"").split(/[,;\n]/)].filter(Boolean).map(e=>normalize(e!)).includes(email)).length===1);
 const document=client.document?.replace(/\D/g,"");
 const hasDoc=Boolean(document&&document.length===14&&new RegExp("(?<!\\d)"+document.split("").join("[.\\s/\\-]*")+"(?!\\d)").test(text));
 return hasDoc||[...unique,...uniqueEmails].some(anchor=>n.includes(" "+anchor+" "));
}
export function validatedAIRoute(raw:unknown,clients:AIClient[],text:string,knownId:string|null){
 const result=emailAIRouteSchema.parse(raw);
 if(result.confidence<90||!result.clientId||!clients.some(c=>c.id===result.clientId)||knownId&&result.clientId!==knownId)return null;
 const client=clients.find(c=>c.id===result.clientId)!;
 if(!knownId&&(!result.evidence.trim()||!normalize(text).includes(normalize(result.evidence))||!routingEvidence(client,clients,result.evidence)))return null;
 if(!["ACCOUNTS_PAYABLE","ACCOUNTS_RECEIVABLE","GENERAL"].includes(result.area))return null;
 return result;
}
