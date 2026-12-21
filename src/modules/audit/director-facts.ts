import type {PilotReading} from "./server/pilot-reading";
import type {AuditAccountBalance} from "./transitory-accounts";
import type {DirectorFact} from "./director-engine";
export function directorFacts(reading:PilotReading,accounts:AuditAccountBalance[]=[]):DirectorFact[]{
 if(reading.documentEntries)return reading.documentEntries.filter(r=>r.kind==="MOVEMENT").map(r=>({ref:r.ref,date:String(r.date),competenceDate:null,dueDate:null,description:String(r.description),counterparty:typeof r.counterparty==="string"?r.counterparty:null,amount:typeof r.amount==="number"?r.amount:null,categories:typeof r.category==="string"?[r.category]:[],sourcePage:typeof r.sourcePage==="number"?r.sourcePage:undefined}));
 return reading.rows.map(r=>{const account=accounts.find(a=>a.id===r.accountId),sign=r.flow==="PAYABLE"?-1:1;return {ref:r.ref,date:r.dueDate,competenceDate:r.competenceDate,dueDate:r.dueDate,paymentDate:r.paymentDate,description:r.description,counterparty:r.counterparty,amount:sign*r.total,cashAmount:r.paymentDate?sign*r.paid:null,status:r.status,categories:r.categories,categoryAllocations:r.categoryAllocations?.map(a=>({...a,amount:sign*Math.abs(a.amount)})),costCenters:r.costCenters,accountId:r.accountId,accountName:account?.name||r.accountName,accountType:account?.type||r.accountType,accountProvided:r.accountProvided,installment:r.installment,outstanding:r.outstanding};});
}
