import type {ContaAzulAuditEntry} from "./financial-history-engine";
export type PilotSettlement={id:string;date:string|null;composition:Record<string,number>};
export type PilotSourceRow=ContaAzulAuditEntry&{ref:string;period:"CURRENT"|"HISTORY";settlements?:{state:"AVAILABLE"|"UNAVAILABLE"|"NOT_APPLICABLE";records:PilotSettlement[];reason?:string}};
export type PilotTotals={count:number;totalCents:number;paidCents:number;outstandingCents:number;missingCategory:number;missingCompetence:number;missingPaymentDate:number};
export function pilotTotals(rows:ContaAzulAuditEntry[]):PilotTotals{
 return {count:rows.length,totalCents:rows.reduce((s,r)=>s+Math.round(r.total*100),0),paidCents:rows.reduce((s,r)=>s+Math.round(r.paid*100),0),outstandingCents:rows.reduce((s,r)=>s+Math.round(r.outstanding*100),0),missingCategory:rows.filter(r=>!r.categories.length).length,missingCompetence:rows.filter(r=>!r.competenceDate).length,missingPaymentDate:rows.filter(r=>r.paid>0&&!r.paymentDate).length};
}
export function comparablePilotRows(rows:ContaAzulAuditEntry[]){return rows.map(r=>({id:r.flow+":"+r.id,accountId:r.accountId||null,accountName:r.accountName||null,accountType:r.accountType||null,accountProvided:r.accountProvided||false,installment:r.installment||null,categoryAllocations:[...(r.categoryAllocations||[])].sort((a,b)=>a.name.localeCompare(b.name)||a.amount-b.amount),description:r.description,counterparty:r.counterparty,due:r.dueDate,status:r.status,competence:r.competenceDate,paymentDate:r.paymentDate||null,categories:[...r.categories].sort(),costCenters:[...r.costCenters].sort(),total:Math.round(r.total*100),paid:Math.round(r.paid*100),outstanding:Math.round(r.outstanding*100)})).sort((a,b)=>a.id.localeCompare(b.id));}
export function assertPilotReadingsMatch(primary:ContaAzulAuditEntry[],control:ContaAzulAuditEntry[]){
 const a=comparablePilotRows(primary),b=comparablePilotRows(control);
 if(new Set(a.map(r=>r.id)).size!==a.length||new Set(b.map(r=>r.id)).size!==b.length||JSON.stringify(a)!==JSON.stringify(b))throw Error("As duas leituras do Conta Azul divergiram em registros ou valores. A base não foi liberada para a IA; repita a conferência.");
}
export function pilotLateSettlements(rows:PilotSourceRow[]){
 return rows.flatMap(row=>{const dates=[...new Set([row.paymentDate,...(row.settlements?.records.map(s=>s.date)||[])].filter((date):date is string=>Boolean(date&&date>row.dueDate)))].sort();return dates.length?[{ref:row.ref,description:row.description,dueDate:row.dueDate,dates,daysAfterDue:Math.round((+new Date(dates.at(-1)!+"T12:00:00Z")-+new Date(row.dueDate+"T12:00:00Z"))/86400000)}]:[];});
}
export type PilotPoint={title:string;severity:"CRITICAL"|"WARNING"|"INFO";reason:string;entryRefs:string[];nextCheck:string};
export type PilotRuleReview={ruleId:string;assessment:"SUPPORTED"|"NEEDS_DOCUMENT"|"LIKELY_FALSE_POSITIVE";reason:string;entryRefs:string[]};
export type PilotAIReview={cached?:boolean;summary:string;points:PilotPoint[];ruleReviews:PilotRuleReview[];limitations:string[];model:string;inputTokens:number|null;outputTokens:number|null;analyzedRows:number;reviewedAt:string;validationNotes?:string[]};
