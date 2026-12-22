export type ClosingPendingRow={id:string;flow:"PAYABLE"|"RECEIVABLE";description:string;counterparty:string|null;dueDate:string;accountName:string|null;categories:string[];totalCents:number;outstandingCents:number|null;paidAfterClosingCents:number|null;reason?:string};
export type ClosingPending={version:1;date:string;readAt:string;coverageStart:string;rows:ClosingPendingRow[];limitations:string[];payable:{count:number;amountCents:number};receivable:{count:number;amountCents:number};unconfirmed:number};
export function closingPendingTotals(rows:ClosingPendingRow[]){
 const sum=(flow:ClosingPendingRow["flow"])=>{const confirmed=rows.filter(r=>r.flow===flow&&r.outstandingCents!==null&&r.outstandingCents>0);return {count:confirmed.length,amountCents:confirmed.reduce((s,r)=>s+r.outstandingCents!,0)};};
 return {payable:sum("PAYABLE"),receivable:sum("RECEIVABLE"),unconfirmed:rows.filter(r=>r.outstandingCents===null).length};
}
export function closingPendingFrom(value:unknown):ClosingPending|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const item=(value as {closingPending?:unknown}).closingPending;
 if(!item||typeof item!=="object"||Array.isArray(item))return null;
 const parsed=item as ClosingPending;
 return parsed.version===1&&typeof parsed.date==="string"&&Array.isArray(parsed.rows)&&parsed.payable&&parsed.receivable?parsed:null;
}
import type {AuditFindingDraft} from "./types";
/** One validation per CA title and flow, independent of cash-movement rules. */
export function closingPendingFindings(pending:ClosingPending|null):AuditFindingDraft[]{
 if(!pending)return [];
 const seen=new Set<string>(),money=(n:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(n/100),date=pending.date.split("-").reverse().join("/");
 return pending.rows.flatMap(row=>{
  if(row.outstandingCents!==null&&row.outstandingCents<=0)return [];
  const key=row.flow+":"+row.id;if(seen.has(key))return [];seen.add(key);
  const payable=row.flow==="PAYABLE",unconfirmed=row.outstandingCents===null;
  return [{localId:"CA_CLOSING_PENDING:"+key,ruleCode:"CA_CLOSING_PENDING_"+row.flow,flow:row.flow,severity:"WARNING" as const,
   title:`Validar ${payable?"pagamento":"recebimento"} ${unconfirmed?"no fechamento":"pendente"}: ${row.description}`,
   description:(unconfirmed?`O saldo deste título no fechamento de ${date} não foi confirmado. ${row.reason||"Conferir as baixas e os documentos antes de concluir."}`:`No fechamento de ${date}, este título tinha ${money(row.outstandingCents!)} ${payable?"a pagar":"a receber"}, com vencimento em ${row.dueDate.split("-").reverse().join("/")}.`)+(row.paidAfterClosingCents?` O CA informou ${money(row.paidAfterClosingCents)} de principal baixado após o fechamento. Conferir o saldo remanescente antes de programar outro pagamento ou cobrança.`:"")+" É um ponto de validação do operador, sem presumir erro ou autorizar movimentação financeira.",
   subject:row.counterparty||row.description,category:row.categories.join(" / ")||null,amount:row.outstandingCents===null?null:row.outstandingCents/100,
   evidence:[{label:"Título no Conta Azul",value:row.id},{label:"Fechamento auditado",value:pending.date},{label:"Vencimento",value:row.dueDate},{label:"Saldo pendente no fechamento",value:unconfirmed?"Não confirmado — conferir":money(row.outstandingCents!)},{label:"Principal baixado depois do fechamento",value:row.paidAfterClosingCents===null?"Não confirmado":money(row.paidAfterClosingCents)},...(row.accountName?[{label:"Conta financeira",value:row.accountName}]:[]),...(row.reason?[{label:"Motivo para conferência",value:row.reason}]:[])]
  }];
 });
}
