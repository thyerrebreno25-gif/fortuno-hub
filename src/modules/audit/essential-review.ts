import type {AuditFindingDraft} from "./types";
import type {DirectorFact} from "./director-engine";
export const ESSENTIAL_AUDIT_VERSION=2;
export function essentialFinancialResult(currentCount:number,historyCount:number,findings:AuditFindingDraft[]){
 const totalChecks=Math.max(1,currentCount*2),failed=findings.filter(f=>f.severity!=="INFO").length;
 return {healthScore:Math.max(0,100-failed*5),totalChecks,passedChecks:Math.max(0,totalChecks-failed),metrics:{historyItems:historyCount,currentItems:currentCount,recurringProfiles:0,missingRecurring:0,overdue:0,open:0,competenceDivergences:findings.filter(f=>f.description.includes("Competência cadastrada")).length,categoryDivergences:findings.filter(f=>f.ruleCode==="STATEMENT_CATEGORY_COMPARISON"||f.ruleCode==="STATEMENT_UNIDENTIFIED_CATEGORY").length,duplicates:findings.filter(f=>f.ruleCode==="STATEMENT_DUPLICATE").length,amountVariations:0,payableFindings:findings.filter(f=>f.flow==="PAYABLE").length,receivableFindings:findings.filter(f=>f.flow==="RECEIVABLE").length}};
}
export const foldAudit=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g," ").replace(/\s+/g," ").trim();
export const unidentifiedCategory=(value:string)=>/\bA IDENTIFICAR\b/.test(foldAudit(value));
const money=(value:number)=>value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const monthIndex=(s:string)=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;
const monthAt=(index:number)=>new Date(Date.UTC(Math.floor(index/12),index%12,1)).toISOString().slice(0,7);
function description(value:string){return foldAudit(value.replace(/\((?:tem saldo|saldo para|pago no|pagar no)[^)]*\)/gi," ").replace(/\b\d{1,3}\s*\/\s*\d{1,3}\b/g," ").replace(/\b\d{1,2}[.]\d{1,2}(?:[.]\d{2,4})?\b/g," ")).replace(/\b(?:JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b/g," ").replace(/\s+/g," ").trim();}
function identity(row:DirectorFact){const desc=description(row.description);if(desc.length<5||/^(PIX|PAGAMENTO|TRANSFERENCIA|RECEBIMENTO)$/.test(desc))return null;return `${Math.sign(row.amount||0)}|${foldAudit(row.counterparty||"")}|${desc}`;}
const categoryKey=(row:DirectorFact)=>row.categories.map(foldAudit).sort().join("|");
const reference=(row:DirectorFact)=>({label:row.ref,value:`${row.date} · ${row.description} · ${money(row.amount||0)} · categoria: ${row.categories.join(" / ")||"não informada"}${row.competenceDate?" · competência: "+row.competenceDate:""}`});
/** Only actual statement rows in the selected interval create adjustments. */
export function essentialStatementReview(input:{rows:DirectorFact[];start:string;end:string}){
 const unique=new Map<string,DirectorFact>();
 for(const row of input.rows)if(!/CANCELAD|PERDID/.test(foldAudit(row.status||""))&&row.amount!==null&&Number.isFinite(row.amount)&&row.date<=input.end)unique.set(row.ref,row);
 const rows=[...unique.values()],current=rows.filter(row=>row.date>=input.start),findings:AuditFindingDraft[]=[];
 for(const row of current){
  if(row.isTransfer)continue;
  if(/\bSOCIOS?\b|PRO LABORE|DISTRIBUICAO DE LUCROS/.test(foldAudit(row.categories.join(" "))))continue;
  const key=identity(row),previousMonth=monthAt(monthIndex(row.date)-1);
  const prior=key?rows.filter(other=>other.date.slice(0,7)===previousMonth&&identity(other)===key):[];
  const previous=prior.length===1?prior[0]:null;
  const issues:string[]=[],suggestions:string[]=[],evidence=[reference(row)];
  let code="STATEMENT_ADJUSTMENT";
  if(row.categories.some(unidentifiedCategory)){
   issues.push(`Categoria atual: ${row.categories.join(" / ")}.`);
   suggestions.push(previous&&!previous.categories.some(unidentifiedCategory)?`Conferir o documento e classificar o lançamento; no pagamento correspondente de ${previousMonth}, a categoria era ${previous.categories.join(" / ")}.`:"Identificar a natureza deste lançamento e preencher a categoria no CA.");
   code="STATEMENT_UNIDENTIFIED_CATEGORY";
  }else if(previous&&row.categories.length&&previous.categories.length&&!previous.categories.some(unidentifiedCategory)&&categoryKey(row)!==categoryKey(previous)){
   issues.push(`Categoria deste pagamento: ${row.categories.join(" / ")}. No pagamento correspondente de ${previousMonth}: ${previous.categories.join(" / ")}.`);
   suggestions.push(`Conferir se a natureza permanece a mesma; nesse caso, ajustar a categoria para ${previous.categories.join(" / ")}.`);
   code="STATEMENT_CATEGORY_COMPARISON";
  }
  const monthly=/CONTABIL|HONORARIOS? CONTABEIS|BPO FORTUNO|ALUGUEL|CONDOMINIO|ENERGIA|INTERNET|TELEFONIA/.test(foldAudit(row.description+" "+(row.counterparty||"")));
  if(previous&&monthly&&row.competenceDate&&previous.competenceDate){
   const offset=monthIndex(previous.date)-monthIndex(previous.competenceDate),expected=monthAt(monthIndex(row.date)-offset);
   if((offset===0||offset===1)&&row.competenceDate.slice(0,7)!==expected){
    issues.push(`Competência cadastrada: ${row.competenceDate.slice(0,7)}. O pagamento correspondente do mês anterior usa ${previous.competenceDate.slice(0,7)}; mantendo esse padrão, a referência atual seria ${expected}.`);
    suggestions.push(`Conferir a nota ou contrato e, confirmada a referência mensal, ajustar a competência para ${expected}. Preservar a data do movimento.`);
    if(code==="STATEMENT_ADJUSTMENT")code="STATEMENT_COMPETENCE_COMPARISON";
   }
  }
  if(!issues.length)continue;
  if(previous)evidence.push(reference(previous));
  findings.push({localId:code+":"+row.ref,ruleCode:code,flow:(row.amount||0)<0?"PAYABLE":"RECEIVABLE",severity:"WARNING",title:`Revisar ${row.description} · ${row.date.split("-").reverse().join("/")}`,description:issues.join("\n"),subject:row.counterparty||row.description,category:row.categories.join(" / "),competence:row.competenceDate,amount:Math.abs(row.amount||0),evidence:[...evidence,{label:"Sugestão de ajuste",value:suggestions.join(" ")}]});
 }
 const groups=new Map<string,DirectorFact[]>();
 for(const row of current){if(row.isTransfer||!identity(row)||/\bSOCIOS?\b|PRO LABORE/.test(foldAudit(row.categories.join(" "))))continue;const key=[row.date,identity(row),foldAudit(row.description),Math.round((row.amount||0)*100),row.competenceDate||"",categoryKey(row)].join("|");groups.set(key,[...(groups.get(key)||[]),row]);}
 for(const [key,items] of groups){if(items.length<2)continue;const first=items[0];findings.push({localId:"STATEMENT_DUPLICATE:"+key,ruleCode:"STATEMENT_DUPLICATE",flow:(first.amount||0)<0?"PAYABLE":"RECEIVABLE",severity:"WARNING",title:`Conferir ${items.length} movimentos iguais em ${first.date.split("-").reverse().join("/")}`,description:`O próprio extrato possui ${items.length} linhas distintas com descrição, data e valor de ${money(first.amount||0)} iguais. Pagamentos de outros meses não entram nesta contagem.`,subject:first.counterparty||first.description,amount:Math.abs(first.amount||0),evidence:[...items.map(reference),{label:"Sugestão de ajuste",value:"Comparar as linhas do extrato e os comprovantes. Corrigir apenas se a repetição for confirmada; não excluir parcelas mensais legítimas."}]});}
 return {findings,currentRecords:current.length,historyRecords:rows.length-current.length,rows};
}
