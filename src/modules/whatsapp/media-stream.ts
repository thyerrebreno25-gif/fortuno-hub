
import "server-only";
import {lookup} from "node:dns/promises";
import {request} from "node:https";
import {Readable} from "node:stream";
import {isIP} from "node:net";
export const MAX_ARCHIVED_MEDIA_BYTES=2_000_000_000;
export function publicMediaAddress(value:string){
 if(isIP(value)===4){
  const [a,b,c]=value.split(".").map(Number);
  return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
 }
 return isIP(value)===6&&/^[23][0-9a-f]{3}:/i.test(value)&&!/^2001:(?:db8|0|2):/i.test(value);
}
export type RemoteMediaStream={body:ReadableStream<Uint8Array>;mimeType:string;size:number|null};
/** Resolve and pin a public address; never forward provider tokens to a media URL. */
export async function openMediaStream(raw:string,signal:AbortSignal,redirects=0):Promise<RemoteMediaStream>{
 const url=new URL(raw);
 if(url.protocol!=="https:"||url.username||url.password||url.port&&url.port!=="443"||url.hostname==="localhost")throw Error("Endereço de mídia não permitido.");
 const hostname=url.hostname.replace(/^\[|\]$/g,""),addresses=isIP(hostname)?[{address:hostname,family:isIP(hostname)}]:await lookup(hostname,{all:true});
 if(!addresses.length||addresses.some(a=>!publicMediaAddress(a.address)))throw Error("Endereço de mídia não permitido.");
 const address=addresses[0];
 return new Promise((resolve,reject)=>{
  const req=request(url,{signal,lookup:(_host,options,callback)=>{
   if(typeof options==="object"&&options.all)callback(null,[{address:address.address,family:address.family}]);
   else callback(null,address.address,address.family);
  },headers:{Accept:"*/*"}},res=>{
   const status=res.statusCode||0;
   if([301,302,303,307,308].includes(status)&&res.headers.location&&redirects<2){
    res.resume();void openMediaStream(new URL(res.headers.location,url).href,signal,redirects+1).then(resolve,reject);return;
   }
   if(status!==200){res.resume();reject(Object.assign(Error("O servidor não disponibilizou o arquivo."),{status}));return;}
   const n=Number(res.headers["content-length"]),size=Number.isSafeInteger(n)&&n>0?n:null;
   if(size&&size>MAX_ARCHIVED_MEDIA_BYTES){res.destroy();reject(Error("Arquivo maior que o limite de mídia suportado pelo WhatsApp."));return;}
   resolve({body:Readable.toWeb(res) as ReadableStream<Uint8Array>,mimeType:String(res.headers["content-type"]||"application/octet-stream").split(";")[0].replace(/[\r\n]/g,"").slice(0,150),size});
  });
  req.setTimeout(30000,()=>req.destroy(Error("Tempo esgotado ao receber a mídia.")));
  req.on("error",reject);req.end();
 });
}
