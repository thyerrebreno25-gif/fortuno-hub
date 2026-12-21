import type {AuditAccountBalance} from "./transitory-accounts";
export function closingBalanceCoverage(accounts:AuditAccountBalance[]|null,date:string){
 if(!accounts)return null;
 const confirmed=accounts.filter(a=>a.date===date&&a.reference==="CLOSING"&&a.method==="RECONSTRUCTED"&&a.balanceCents!==null).length;
 return {date,total:accounts.length,confirmed,unavailable:accounts.length-confirmed,reasons:[...new Set(accounts.filter(a=>a.balanceCents===null).map(a=>a.reason).filter((s):s is string=>Boolean(s)))]};
}
