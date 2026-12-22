import {closingPendingFrom} from "./closing-pending";
import type {AuditAccountBalance} from "./transitory-accounts";
export function auditReportAnalysis(summary:Record<string,unknown>){
 const ai=summary.batchAI&&typeof summary.batchAI==="object"?summary.batchAI as Record<string,unknown>:{};
 const batch=summary.batch&&typeof summary.batch==="object"?summary.batch as Record<string,unknown>:{};
 const strings=(value:unknown)=>Array.isArray(value)?value.filter((v):v is string=>typeof v==="string"):[];
 const accounts=Array.isArray(summary.accountBalances)?summary.accountBalances:Array.isArray(summary.transitoryBalances)?summary.transitoryBalances:[];
 const director=summary.directorAudit&&typeof summary.directorAudit==="object"?summary.directorAudit as Record<string,unknown>:{};
 const coverage=Array.isArray(director.coverage)?director.coverage.filter((c):c is {title:string;status:string;criterion:string;findings:number}=>!!c&&typeof c==="object"&&typeof c.title==="string"&&typeof c.status==="string"&&typeof c.criterion==="string"&&typeof c.findings==="number"):[];
 return {closingPending:closingPendingFrom(summary),directorStandard:{version:typeof director.version==="number"?director.version:0,coverage},ai:{complete:batch.aiComplete===true,analyzedRows:typeof batch.analyzedRows==="number"?batch.analyzedRows:0,models:strings(batch.models),summaries:strings(ai.summaries),limitations:strings(ai.limitations)},accountBalances:accounts.filter((a):a is AuditAccountBalance=>!!a&&typeof a==="object"&&typeof a.id==="string"&&typeof a.name==="string"&&typeof a.type==="string"&&typeof a.date==="string"&&(a.balanceCents===null||typeof a.balanceCents==="number"&&Number.isSafeInteger(a.balanceCents)))};
}
