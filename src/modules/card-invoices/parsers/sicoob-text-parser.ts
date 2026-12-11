import type {PdfTextLine} from "../pdf-reader.client";
import type {ParsedInvoice,ParsedInvoiceItem} from "../types";
const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[|]/g," ").replace(/\s+/g," ").trim();
const cents=(value:string)=>Math.round(Number(value.replace(/R\$/gi,"").replace(/\s|\./g,"").replace(",",".").replace(/[()]/g,""))*100);
const format=(value:number)=>(value/100).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const amountAtEnd=/([+-]?\s*(?:R\$\s*)?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\s*$/;
const dateAtStart=/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s+(.+)/;
const stopSection=/^(?:-*\s*)?(?:ENCARGOS FINANCEIROS|OUTROS ENCARGOS|TARIFAS DE SERVICOS|DEM[O]?N?STRATIVO DE PAGAMENTO|LIMITES (?:TOTAIS|DISPONIVEIS)|RESUMO|PERFIL DE CONSUMO)/i;
function transactionDate(day:number,month:number,year:number|undefined,dueDate:string|null,installment?:string){
 if(!year){
  const dueYear=Number(dueDate?.slice(0,4)||new Date().getFullYear()),dueMonth=Number(dueDate?.slice(5,7)||12);
  const latest=new Date(Date.UTC(dueYear,dueMonth-1-(Number(installment?.split("/")[0]||1)-1),1));
  year=latest.getUTCFullYear();if(month>latest.getUTCMonth()+1)year--;
 }
 const value=new Date(Date.UTC(year,month-1,day));
 return value.getUTCMonth()===month-1&&value.getUTCDate()===day?value.toISOString().slice(0,10):null;
}
export function parseSicoobInvoiceLines(source:PdfTextLine[]):ParsedInvoice{
 const lines=source.map(line=>({...line,text:normalize(line.text)})),text=lines.map(l=>l.text).join("\n");
 const due=text.match(/VENCIMENTO\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/i);
 const dueDate=due?due[3]+"-"+due[2]+"-"+due[1]:null;
 const stated=text.match(/TOTAL\s+DA\s+FATURA\s*:?\s*(?:R\$\s*)?([\d.]+,\d{2})/i)||text.match(/SALDO\s+TOTAL\s*:?\s*(?:R\$\s*)?([\d.]+,\d{2})/i);
 const invoiceCents=stated?cents(stated[1]):null;
 const warnings:string[]=[],items:ParsedInvoiceItem[]=[];
 let active=false,cardLastDigits:string|undefined,cardSum=0,cardOpen=false;
 for(let i=0;i<lines.length;i++){
  const line=lines[i],value=line.text;
  if(/^(?:MOVIMENTOS|LANCAMENTOS)\b/i.test(value)){active=true;continue;}
  const card=value.match(/^GASTOS\s+DE\s+.+\((\d{4})\)\s*$/i);
  if(card){active=true;cardLastDigits=card[1];cardSum=0;cardOpen=true;continue;}
  if(stopSection.test(value)){active=false;cardOpen=false;continue;}
  const subtotal=value.match(/^TOTAL\s*:?\s*(?:R\$\s*)?([\d.]+,\d{2})$/i);
  if(subtotal&&cardOpen){
   const expected=cents(subtotal[1]);
   if(expected!==cardSum)warnings.push("Cartão final "+cardLastDigits+": lançamentos de R$ "+format(cardSum)+", mas o subtotal informa R$ "+format(expected)+". Diferença de R$ "+format(cardSum-expected)+". Confira as linhas desta seção.");
   cardOpen=false;cardLastDigits=undefined;continue;
  }
  const date=value.match(dateAtStart);
  if(!date||/SICOOB|EXTRATO DE FATURA|INTERNET BANKING/i.test(date[4]))continue;
  let body=date[4],amount=body.match(amountAtEnd),international=false;
  // Join only an incomplete movement with its own continuation, never two dated rows.
  if(!amount){
   const next=lines[i+1];
   if(next&&!dateAtStart.test(next.text)&&!stopSection.test(next.text)&&!/^TOTAL\b/i.test(next.text)&&next.page===line.page&&Math.abs(next.y-line.y)<=20){
    const continuation=next.text.match(amountAtEnd);
    if(continuation&&(/^(?:US\$|U\$|USD|EUR|GBP|€)/i.test(next.text)||/^[+-]?\s*(?:R\$\s*)?[\d.]+,\d{2}$/.test(next.text))){
     international=/US\$|U\$|USD|EUR|GBP|V\.?DOL/i.test(next.text);
     body+=" "+next.text;amount=body.match(amountAtEnd);i++;
    }
   }
  }
  if(!active&&amount)active=true;
  if(!active)continue;
  if(!amount){warnings.push("Lançamento de "+date[1]+"/"+date[2]+" sem valor reconhecido. Confira a linha no arquivo.");continue;}
  const description=body.slice(0,amount.index).replace(/\s+(?:US\$|U\$|USD|EUR|GBP).*$/i,"").trim();
  if(!description||/^SALDO ANTERIOR\b/i.test(description))continue;
  const installmentMatch=description.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  const installment=installmentMatch&&+installmentMatch[1]>=1&&+installmentMatch[1]<=+installmentMatch[2]&&+installmentMatch[2]>=2?Number(installmentMatch[1])+"/"+Number(installmentMatch[2]):undefined;
  const parsedDate=transactionDate(+date[1],+date[2],date[3]?+date[3]:undefined,dueDate,installment);
  if(!parsedDate){warnings.push("Data inválida no movimento "+date[1]+"/"+date[2]+". Confira o arquivo.");continue;}
  const amountCents=cents(amount[1]);if(!amountCents)continue;
  const payment=/^PAGAMENTO\b/i.test(description),itemCard=description.match(/\((\d{4})\)/)?.[1]||cardLastDigits,iof=/^IOF\b/i.test(description);
  items.push({id:items.length+1,date:parsedDate,description,amount:amountCents/100,installment,cardLastDigits:itemCard,transactionType:payment?"INVOICE_PAYMENT":amountCents<0?"INVOICE_CREDIT":iof?"INTERNATIONAL_IOF":international?"INTERNATIONAL_PURCHASE":installment?"INSTALLMENT_PURCHASE":"PURCHASE",exportable:!payment});
  if(cardOpen&&!payment)cardSum+=amountCents;
 }
 if(!items.some(item=>item.exportable))throw new Error("Não foi possível estruturar os movimentos da fatura Sicoob. Envie o arquivo completo e confira a legibilidade.");
 const identified=items.filter(item=>item.exportable).reduce((sum,item)=>sum+Math.round(item.amount*100),0);
 if(!dueDate)warnings.push("O vencimento não foi identificado automaticamente. Confira a data na revisão.");
 if(invoiceCents===null)warnings.push("O valor final da fatura não foi identificado automaticamente. Confira o total na revisão.");
 else if(invoiceCents!==identified)warnings.push("A soma dos lançamentos foi R$ "+format(identified)+", mas a fatura informa R$ "+format(invoiceCents)+". Diferença de R$ "+format(identified-invoiceCents)+". Confira antes de exportar ou enviar.");
 const saldo=text.match(/SALDO\s+TOTAL\s*(?:R\$\s*)?([\d.]+,\d{2})/i);
 if(saldo&&invoiceCents!==null&&cents(saldo[1])!==invoiceCents)warnings.push("O total da fatura e o saldo total do documento divergem. Confira o demonstrativo do banco.");
 return {bank:"Sicoob",invoiceTotal:invoiceCents===null?null:invoiceCents/100,dueDate,items,warnings};
}
