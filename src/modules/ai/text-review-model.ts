import {z} from "zod";
export const reviewRequestSchema=z.object({
 channel:z.enum(["WHATSAPP","EMAIL"]),
 automatic:z.boolean().optional(),
 mode:z.enum(["CORRECT","CLEAR","FORMAL"]).default("CORRECT"),
 segments:z.array(z.object({id:z.string().max(20),text:z.string().max(12000)})).min(1).max(300)
}).strict().superRefine((v,ctx)=>{
 if(v.segments.reduce((sum,s)=>sum+s.text.length,0)>12000)ctx.addIssue({code:"custom",message:"Revise até 12.000 caracteres de cada vez."});
 if(new Set(v.segments.map(s=>s.id)).size!==v.segments.length)ctx.addIssue({code:"custom",message:"Trechos repetidos."});
 if(!v.segments.some(s=>s.text.trim()))ctx.addIssue({code:"custom",message:"Escreva uma mensagem antes de revisar."});
});
export type ReviewSegment={id:string;text:string};
export const reviewResultSchema=z.object({segments:z.array(z.object({id:z.string(),text:z.string()})),note:z.string()});
const protectedPattern=/(?:chave[ \t]+pix|pix|conta|ag[eê]ncia|cpf|cnpj)[ \t]*[:=][ \t]*\S+|\x60\x60\x60[\s\S]*?(?:\x60\x60\x60|$)|\x60[^\x60\n]*(?:\x60|$)|https?:\/\/[^\s<>]+|www\.[^\s<>]+|[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[\p{L}]{2,}|@(?:\d+|[\p{L}\d_]+)|\b(?=[\p{L}\d_-]*\d)[\p{L}\d_-]+\b|\d+(?:[.,:/+-]\d+)*/giu;
export function prepareReview(segments:ReviewSegment[]){
 if(segments.some(s=>s.text.includes("[[FORTUNO_")))throw Error("Retire os marcadores reservados antes de revisar.");
 if(segments.some(s=>/\b(?:senha|password|api[_ -]?key|access[_ -]?token|refresh[_ -]?token)\s*[:=]\s*\S+/i.test(s.text)))throw Error("Retire senhas e credenciais do texto antes de usar a revisão com IA.");
 const tokens=new Map<string,string>(),expected=new Map<string,string[]>();
 const masked=segments.map(s=>{
  const placeholders:string[]=[];
  const text=s.text.replace(protectedPattern,value=>{const key="[[FORTUNO_"+tokens.size+"]]";tokens.set(key,value);placeholders.push(key);return key;});
  expected.set(s.id,placeholders);return {id:s.id,text};
 });
 return {segments:masked,restore(value:unknown){
  const result=reviewResultSchema.parse(value);
  if(result.segments.length!==segments.length)throw Error("A revisão não preservou todos os trechos. O rascunho original foi mantido.");
  return {note:result.note.slice(0,500),segments:result.segments.map((s,i)=>{
   if(s.id!==segments[i].id)throw Error("A revisão mudou a estrutura do texto. O original foi mantido.");
   const matches=s.text.match(/\[\[FORTUNO_\d+\]\]/g)||[];
   if(JSON.stringify(matches)!==JSON.stringify(expected.get(s.id)))throw Error("A revisão não preservou os identificadores. O original foi mantido.");
   if(/\d/.test(s.text.replace(/\[\[FORTUNO_\d+\]\]/g,"")))throw Error("A revisão acrescentou um número não informado. O original foi mantido.");
   if(s.text.length>18000||segments[i].text.trim()&&!s.text.trim())throw Error("A revisão está incompleta. O original foi mantido.");
   const restored=s.text.replace(/\[\[FORTUNO_\d+\]\]/g,key=>tokens.get(key)!);
   const original=segments[i].text;
   return {id:s.id,text:original.trim()?(original.match(/^\s*/)?.[0]||"")+restored.trim()+(original.match(/\s*$/)?.[0]||""):original};
  })};
 }};
}

export function writingCompletion(value:unknown){if(typeof value!=="string")return "";const text=value.trim().slice(0,140);return !text||/[\d<>]|https?:|@|\[\[FORTUNO_/i.test(text)||/\b(?:paguei|pago|pagamento efetuado|confirmado|aprovado|amanha|hoje|prazo|garant|senha|conta|agencia)\b/i.test(text.normalize("NFD").replace(/[\u0300-\u036f]/g,""))?"":text;}
