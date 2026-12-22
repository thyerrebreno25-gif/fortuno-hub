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
