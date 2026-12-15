
import {z} from "zod";
import {contractSchema,digits,normalize,validDate,type ContractReview} from "./model";
import type {DocumentLine} from "./parsers";
export const CONTRACT_PAGE_LIMIT=40;
export const CONTRACT_TEXT_LIMIT=100000;
export const contractFields=["buyer","buyerDocument","seller","sellerDocument","description","originalDate","firstDueDate","installments","amountCents","totalCents","frequency","dueDay","paymentMethod"] as const;
const nullableText=z.string().max(500).nullable();
export const contractAIResult=z.object({
 buyer:nullableText,buyerDocument:nullableText,seller:nullableText,sellerDocument:nullableText,description:nullableText,
 originalDate:nullableText,firstDueDate:nullableText,installments:z.number().int().min(0).max(240).nullable(),
 amountCents:z.number().int().min(0).max(100000000000).nullable(),totalCents:z.number().int().min(0).max(100000000000).nullable(),
 frequency:z.enum(["MONTHLY","YEARLY"]).nullable(),dueDay:z.number().int().min(1).max(31).nullable(),
 paymentMethod:z.enum(["BOLETO_BANCARIO","PIX_PAGAMENTO_INSTANTANEO","TRANSFERENCIA_BANCARIA","CARTAO_CREDITO","OUTRO"]).nullable(),
 feeType:z.enum(["FIXED_INSTALLMENTS","MONTHLY_OPEN_ENDED","MILESTONE","SUCCESS_FEE","MIXED","UNKNOWN"]),
 contractStatus:z.enum(["CLOSED","FIXED_TERM","OPEN_ENDED","UNKNOWN"]),
 summary:z.string().max(1200),warnings:z.array(z.string().max(500)).max(15),
 evidence:z.array(z.object({field:z.enum(contractFields),page:z.number().int().min(1).max(CONTRACT_PAGE_LIMIT),quote:z.string().min(2).max(500)})).max(30)
});
export const contractReadingInput=z.object({
 clientId:z.string().min(1).max(100),fileName:z.string().min(1).max(250),totalPages:z.number().int().min(1).max(CONTRACT_PAGE_LIMIT),
 ocrPages:z.array(z.number().int().min(1).max(CONTRACT_PAGE_LIMIT)).max(CONTRACT_PAGE_LIMIT),
 lowConfidencePages:z.array(z.number().int().min(1).max(CONTRACT_PAGE_LIMIT)).max(CONTRACT_PAGE_LIMIT),
 lines:z.array(z.object({page:z.number().int().min(1).max(CONTRACT_PAGE_LIMIT),text:z.string().min(1).max(4000)})).min(1).max(5000)
}).superRefine((v,ctx)=>{
 if(v.lines.reduce((n,l)=>n+l.text.length,0)>CONTRACT_TEXT_LIMIT)ctx.addIssue({code:"custom",message:"O texto do contrato ultrapassa o limite de leitura. Divida o documento."});
 if([...v.lines.map(l=>l.page),...v.ocrPages,...v.lowConfidencePages].some(p=>p>v.totalPages))ctx.addIssue({code:"custom",message:"A numeração das páginas é inválida."});
 if(Array.from({length:v.totalPages},(_,i)=>i+1).some(p=>!v.lines.some(l=>l.page===p)))ctx.addIssue({code:"custom",message:"Há páginas sem leitura. Confira o PDF antes de usar a IA."});
});
export function contractNeedsAI(lines:DocumentLine[],review:ContractReview){
 return /\b(?:exito|salario minimo|prazo indeterminado|honorarios advocaticios)\b/.test(normalize(lines.map(l=>l.text).join(" ")))||!lines.length||!review.buyer||!review.buyerDocument||!review.seller||!review.description||!review.amountCents||!review.installments||!review.firstDueDate;
}
export function prepareAIContract(raw:unknown,input:z.infer<typeof contractReadingInput>):ContractReview{
 const found=contractAIResult.parse(raw),warnings=[...found.warnings];
 const pageText=new Map(Array.from({length:input.totalPages},(_,i)=>[i+1,normalize(input.lines.filter(l=>l.page===i+1).map(l=>l.text).join(" "))]));
 const evidence=found.evidence.filter(e=>pageText.get(e.page)?.includes(normalize(e.quote)));
 const supported=(field:typeof contractFields[number])=>evidence.some(e=>e.field===field);
 const text=(field:"buyer"|"seller"|"description")=>supported(field)&&(field==="description"||evidence.some(e=>e.field===field&&normalize(e.quote).includes(normalize(found[field]||""))))?found[field]||"":"";
 const document=(field:"buyerDocument"|"sellerDocument")=>{const n=digits(found[field]||"");return supported(field)&&[11,14].includes(n.length)&&evidence.some(e=>e.field===field&&digits(e.quote).includes(n))?n:"";};
 const date=(field:"originalDate"|"firstDueDate")=>{
  const value=found[field];if(!supported(field)||!value||!validDate(value))return "";
  const [year,month,day]=value.split("-"),months=["janeiro","fevereiro","marco","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const valid=evidence.filter(e=>e.field===field).some(e=>{const q=normalize(e.quote);return q.includes(value)||q.includes(day+"/"+month+"/"+year)||new RegExp("\\b0?"+Number(day)+"\\s+de\\s+"+months[Number(month)-1]+"\\s+de\\s+"+year+"\\b").test(q);});
  if(!valid)warnings.push("Data sem confirmação no trecho: "+field+". Preencha após conferir o original.");return valid?value:"";
 };
 const money=(field:"amountCents"|"totalCents")=>{
  const value=found[field];if(!supported(field)||value==null)return 0;
  const verified=evidence.filter(e=>e.field===field).some(e=>[...e.quote.matchAll(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/g)].some(m=>Math.round(Number(m[1].replace(/\./g,"").replace(",","."))*100)===value));
  if(!verified)warnings.push("Valor sem confirmação numérica no trecho: "+field+". Confira e preencha manualmente.");return verified?value:0;
 };
 const all=normalize(input.lines.map(l=>l.text).join(" "));
 const conditional=/honorarios (?:de |ad )?(?:exito|exitum)|ad exitum|em caso de exito|salario minimo/.test(all);
 const regular=found.feeType==="FIXED_INSTALLMENTS"&&!conditional;
 const count=found.installments||0,words=["","um","dois","tres","quatro","cinco","seis","sete","oito","nove","dez","onze","doze"];
 const verifiedCount=evidence.filter(e=>e.field==="installments").some(e=>new RegExp("\\b"+count+"\\b").test(e.quote)||(words[count]&&new RegExp("\\b"+words[count]+"\\b").test(normalize(e.quote))));
 const installments=(regular||found.feeType==="MIXED"||(found.feeType==="FIXED_INSTALLMENTS"&&conditional))&&supported("installments")&&verifiedCount?count:0;
 if(conditional&&found.feeType==="FIXED_INSTALLMENTS")warnings.push("O texto contém honorários condicionais ou base variável. A classificação automática de parcelas fixas foi desconsiderada.");
 const firstDueDate=date("firstDueDate"),amountCents=money("amountCents");
 const totalCents=installments?money("totalCents"):0;
 if(found.evidence.length!==evidence.length)warnings.push("Alguns trechos informados pela IA não conferem com as páginas e foram descartados.");
 if(!regular)warnings.push("Cobrança por condição, etapa ou prazo indeterminado: a programação exige conferência manual. Se houver parcelas fixas preenchidas, são apenas uma proposta; não incluem êxito nem etapas futuras.");
 if(input.lowConfidencePages.length)warnings.push("OCR com baixa confiança nas páginas "+input.lowConfidencePages.join(", ")+". Confira os dados no original.");
 if(/encerrado/i.test(input.fileName)||found.contractStatus==="CLOSED")warnings.push("Documento sinalizado como encerrado: confira a vigência e a autorização antes de cadastrar novas cobranças.");
 if(installments&&amountCents&&totalCents&&installments*amountCents!==totalCents)warnings.push("O total não coincide com valor por cobrança × quantidade. Pode haver condições distintas; confira o contrato.");
 return contractSchema.parse({kind:"CONTRACT",buyer:text("buyer"),buyerDocument:document("buyerDocument"),buyerEmail:"",buyerPhone:"",autoCreateBuyer:true,seller:text("seller"),sellerDocument:document("sellerDocument"),description:text("description"),
 originalDate:date("originalDate"),firstDueDate,startMonth:firstDueDate?firstDueDate.slice(0,7)+"-01":"",installments,amountCents,totalCents,
 frequency:supported("frequency")?found.frequency||"MONTHLY":"MONTHLY",interval:1,dueDay:firstDueDate?Number(firstDueDate.slice(-2)):0,
 paymentMethod:supported("paymentMethod")?found.paymentMethod||"":"",categoryId:"",accountId:"",customerId:"",serviceId:"",
 warnings:[...new Set(["Leitura com IA: confira as evidências e os campos antes de validar ou enviar.",...warnings])].slice(0,40),
 reading:{version:1,source:input.ocrPages.length?"OCR_AI":"TEXT_AI",totalPages:input.totalPages,ocrPages:input.ocrPages,lowConfidencePages:input.lowConfidencePages,feeType:conditional&&found.feeType==="FIXED_INSTALLMENTS"?"MIXED":found.feeType,contractStatus:found.contractStatus,summary:found.summary,evidence,reviewed:false,requiresManualSchedule:!regular,scheduleConfirmed:false,readAt:new Date().toISOString()}
 });
}
