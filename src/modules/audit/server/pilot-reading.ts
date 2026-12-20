import {fetchContaAzulAuditPeriod,type AuditPageTrace} from "./conta-azul-financial-source";
import {auditHistoryPeriod} from "../period";
import {assertPilotReadingsMatch,pilotTotals,type PilotSourceRow} from "../pilot-model";
import {aiFingerprint} from "@/modules/ai/artifacts";
export type PilotReading=Awaited<ReturnType<typeof readAuditPilot>>;
export async function readAuditPilot(clientId:string,start:string,end:string,historyMonths:number){
 const history=auditHistoryPeriod(start,historyMonths),deadline=Date.now()+210000;
 const primary:AuditPageTrace[]=[],control:AuditPageTrace[]=[];
 const current=await fetchContaAzulAuditPeriod(clientId,start,end,deadline,{strict:true,onPage:p=>primary.push(p)});
 const previous=await fetchContaAzulAuditPeriod(clientId,history.start,history.end,deadline,{strict:true,onPage:p=>primary.push(p)});
 // Deliberately change page size to test offsets/duplicates rather than compare a cached first page.
 const currentControl=await fetchContaAzulAuditPeriod(clientId,start,end,deadline,{pageSize:7,strict:true,onPage:p=>control.push(p)});
 const historyControl=await fetchContaAzulAuditPeriod(clientId,history.start,history.end,deadline,{pageSize:7,strict:true,onPage:p=>control.push(p)});
 assertPilotReadingsMatch(current.all,currentControl.all);assertPilotReadingsMatch(previous.all,historyControl.all);
 const rows:PilotSourceRow[]=[...current.all.map(r=>({...r,period:"CURRENT" as const,ref:"CURRENT:"+r.flow+":"+r.id})),...previous.all.map(r=>({...r,period:"HISTORY" as const,ref:"HISTORY:"+r.flow+":"+r.id}))];
 if(rows.length>500||Buffer.byteLength(JSON.stringify(rows),"utf8")>150000)throw Error("O volume ultrapassa o piloto de leitura integral. Nenhuma amostra será enviada como se fosse a base completa.");
 return {version:1,clientId,start,end,history,readAt:new Date().toISOString(),basis:"vencimento" as const,verified:true,hash:aiFingerprint(rows),rows,pages:{primary,control},totals:{currentPayable:pilotTotals(current.payable),currentReceivable:pilotTotals(current.receivable),historyPayable:pilotTotals(previous.payable),historyReceivable:pilotTotals(previous.receivable)},limitations:["Conferência dos títulos devolvidos pela API por vencimento; não equivale à conciliação com extrato bancário.","Situação e saldos em aberto refletem a consulta atual, não necessariamente a situação na data do fechamento.","A lista de títulos pode não informar competência, categoria ou data de pagamento. Campos ausentes não são preenchidos por suposição.","A leitura de controle usa a mesma fonte com paginação diferente. Não é uma comprovação independente contra documentos ou o sistema do banco."]};
}
