type PrepareResponse={id:string;path:string;token:string;bucket:string;mimeType:string;name:string;size:number};
export function composeRequest(body:{action:"create"}):Promise<{draftId:string;from:string}>;
export function composeRequest(body:Record<string,unknown>&{action:"prepare"}):Promise<PrepareResponse>;
export function composeRequest(body:Record<string,unknown>&{action:"remove"}):Promise<{removed:true}>;
export function composeRequest(body:Record<string,unknown>&{action:"send"}):Promise<{sent:true;ticketId?:string;message?:string}>;
export function composeRequest(body:Record<string,unknown>):Promise<Record<string,unknown>>;
export async function composeRequest(body:Record<string,unknown>){
 const uncertain=()=>Object.assign(Error("Não foi possível confirmar o envio. Use Conferir envio antes de tentar novamente."),{code:"EMAIL_SEND_UNCONFIRMED"});
 let response:Response;
 try{response=await fetch("/api/atendimento/compose",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});}
 catch{throw body.action==="send"?uncertain():Error("Não foi possível acessar o Hub. Tente novamente.");}
 let result:Record<string,unknown>;
 try{result=await response.json();}catch{throw body.action==="send"?uncertain():Error("O Hub não retornou uma confirmação válida.");}
 if(!response.ok||result.error)throw Object.assign(Error(String(result.error||"A operação não foi confirmada.")),{code:result.code});
 const confirmed=body.action==="send"?result.sent===true:body.action==="create"?typeof result.draftId==="string"&&typeof result.from==="string":body.action==="prepare"?typeof result.id==="string"&&typeof result.path==="string"&&typeof result.token==="string"&&typeof result.bucket==="string"&&typeof result.mimeType==="string":result.removed===true;
 if(!confirmed)throw body.action==="send"?uncertain():Error("O Hub não confirmou a operação. Tente novamente.");
 return result;
}