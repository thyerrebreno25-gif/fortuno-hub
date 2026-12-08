/** Older impediments stored the reason in metadata; retain that history without rewriting records. */
export function activityEventReason(event:{type?:string;message?:string;metadata?:unknown}){
 if(event.type!=='BLOCKED')return null;
 const metadata=event.metadata&&typeof event.metadata==='object'&&!Array.isArray(event.metadata)?event.metadata as Record<string,unknown>:null;
 const reason=typeof metadata?.reason==='string'?metadata.reason.trim():'';
 return reason&&!event.message?.includes(reason)?reason:null;
}
export function blockedActivityMessage(actor:string,reason:string,batch=false){return `${actor} registrou impedimento${batch?' em lote':''}. Justificativa: ${reason.trim()}`;}
