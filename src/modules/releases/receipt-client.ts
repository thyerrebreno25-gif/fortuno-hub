export const RELEASE_ACK_PREFIX="fortuno:release-ack:";
export function releaseReceiptKey(scope:string,day:string){return RELEASE_ACK_PREFIX+scope+":"+day;}
export function readLocalReleaseReceipt(scope:string,day:string){
 try{return localStorage.getItem(releaseReceiptKey(scope,day));}catch{return null;}
}
export function markLocalReleaseReceipt(scope:string,day:string,state:"pending"|"acknowledged"){
 try{localStorage.setItem(releaseReceiptKey(scope,day),state);}catch{/* Server persistence still works with browser storage disabled. */}
}
export async function acknowledgeRelease(day:string){
 try{return (await fetch("/api/releases",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({day}),keepalive:true})).ok;}catch{return false;}
}
