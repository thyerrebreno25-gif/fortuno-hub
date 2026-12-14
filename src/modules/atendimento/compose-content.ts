export type RichEmailNode={text?:string;tag?:string;href?:string;color?:string;align?:string;children?:RichEmailNode[]};
const escape=(text:string)=>text.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const tags=new Set(["p","div","br","b","strong","i","em","u","s","strike","ul","ol","li","blockquote","a","span","font"]);
export function renderEmailContent(input:unknown){
 let count=0,length=0,plain="";
 function walk(nodes:unknown,depth:number):string{
  if(!Array.isArray(nodes)||depth>24)throw Error("Formatação do e-mail inválida.");
  return nodes.map(node=>{
   if(++count>5000||!node||typeof node!=="object")throw Error("Conteúdo do e-mail muito extenso.");
   const n=node as RichEmailNode;
   if(typeof n.text==="string"){length+=n.text.length;if(length>50000)throw Error("O e-mail ultrapassa 50 mil caracteres.");plain+=n.text;return escape(n.text);}
   const tag=typeof n.tag==="string"?n.tag.toLowerCase():"span";if(!tags.has(tag))throw Error("Formato não suportado no e-mail.");
   if(tag==="br"){plain+="\n";return "<br>";}
   const content=walk(n.children||[],depth+1);if(["p","div","li","blockquote"].includes(tag))plain+="\n";
   let attributes="";
   if(tag==="a"&&typeof n.href==="string"){const url=new URL(n.href);if(!["http:","https:","mailto:"].includes(url.protocol))throw Error("Use um link HTTP, HTTPS ou de e-mail.");attributes+=' href="'+escape(url.href)+'" rel="noopener noreferrer"';}
   const styles:string[]=[];
   if(typeof n.color==="string"&&/^#[a-f0-9]{6}$/i.test(n.color))styles.push("color:"+n.color);
   if(typeof n.align==="string"&&["left","center","right"].includes(n.align))styles.push("text-align:"+n.align);
   if(styles.length)attributes+=' style="'+styles.join(";")+'"';
   const rendered=tag==="font"?"span":tag;
   return "<"+rendered+attributes+">"+content+"</"+rendered+">";
  }).join("");
 }
 const html=walk(input,0);return {html,text:plain.trim()};
}
export function emailRecipients(input:{to:unknown;cc?:unknown;bcc?:unknown}){
 const seen=new Set<string>(),result:{to:string[];cc:string[];bcc:string[]}={to:[],cc:[],bcc:[]};
 for(const key of ["to","cc","bcc"] as const){
  const values=input[key]??[];if(!Array.isArray(values)||values.length>100)throw Error("Revise os destinatários do campo "+key+".");
  for(const raw of values){
   if(typeof raw!=="string"||raw.length>254||!/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+$/i.test(raw.trim()))throw Error("Endereço de e-mail inválido no campo "+key+": "+String(raw).replace(/[\r\n]/g," ").slice(0,100));
   const email=raw.trim().toLowerCase();if(!seen.has(email)){seen.add(email);result[key].push(email);}
  }
 }
 if(!seen.size)throw Error("Informe ao menos um destinatário em Para, Cc ou Cco.");
 if(seen.size>100)throw Error("Use no máximo 100 destinatários por e-mail.");
 return result;
}
export function composeFileInfo(name:string,size:number){
 if(!name.trim()||/[\r\n]/.test(name)||name.length>200||!Number.isSafeInteger(size)||size<=0||size>15*1024*1024)throw Error("Selecione um arquivo válido de até 15 MB.");
 const extension=name.toLowerCase().split(".").at(-1)||"";
 const types:Record<string,string>={pdf:"application/pdf",xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",csv:"text/csv",ods:"application/vnd.oasis.opendocument.spreadsheet",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",txt:"text/plain",zip:"application/zip",ppt:"application/vnd.ms-powerpoint",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation"};
 return {name:name.trim(),size,mimeType:types[extension]||"application/octet-stream"};
}
