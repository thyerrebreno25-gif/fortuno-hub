import {comparablePilotRows} from "./pilot-model";
import {closingPendingFrom} from "./closing-pending";
import type {PilotReading} from "./server/pilot-reading";
import type {AuditAccountBalance} from "./transitory-accounts";
/** Compare the entire normalized base, not a sample or a matching grand total. */
export function compareMcpAudit(base:PilotReading,mcpAccounts:AuditAccountBalance[],control:PilotReading,apiAccounts:AuditAccountBalance[]){
 const samePeriod=base.clientId===control.clientId&&base.start===control.start&&base.end===control.end;
 const movementsMatch=samePeriod&&base.verified&&control.verified&&JSON.stringify(comparablePilotRows(control.rows))===JSON.stringify(comparablePilotRows(base.rows));
 const a=closingPendingFrom(base.analysisContext),b=closingPendingFrom(control.analysisContext);
 const pendingRows=(value:NonNullable<typeof a>)=>value.rows.map(r=>({id:r.id,flow:r.flow,due:r.dueDate,total:r.totalCents,open:r.outstandingCents,after:r.paidAfterClosingCents})).sort((x,y)=>x.id.localeCompare(y.id));
 const pendingMatch=!!a&&!!b&&a.date===base.end&&b.date===base.end&&JSON.stringify(pendingRows(a))===JSON.stringify(pendingRows(b));
 const balanceValues=(rows:AuditAccountBalance[])=>rows.map(r=>({id:r.id,date:r.date,value:r.balanceCents})).sort((x,y)=>x.id.localeCompare(y.id));
 const balancesMatch=mcpAccounts.length===apiAccounts.length&&[...mcpAccounts,...apiAccounts].every(r=>r.balanceCents!==null&&r.date===base.end&&r.reference==="CLOSING"&&r.method!=="CURRENT")&&JSON.stringify(balanceValues(mcpAccounts))===JSON.stringify(balanceValues(apiAccounts));
 return {matches:movementsMatch&&pendingMatch&&balancesMatch,movementsMatch,pendingMatch,balancesMatch,mcpRows:base.rows.length,apiRows:control.rows.length};
}
