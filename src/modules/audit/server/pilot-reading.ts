import {fetchContaAzulAuditPeriod,type AuditPageTrace} from "./conta-azul-financial-source";
import {auditHistoryPeriod} from "../period";
import {assertPilotReadingsMatch,pilotTotals,type PilotSourceRow} from "../pilot-model";
import {aiFingerprint} from "@/modules/ai/artifacts";
import {AUDIT_PILOT_READING_VERSION} from "../pilot-policy";
import {enrichPilotSettlements} from "./pilot-settlements";
import {auditDate} from "../period";
export type PilotReading=Omit<Awaited<ReturnType<typeof readAuditPilot>>,"basis">&{basis:"vencimento"|"movimentacao";sourceIdentity?:string;documentEntries?:Array<Record<string,unknown>&{ref:string}>;segment?:{index:number;count:number;totalRows:number};analysisContext?:unknown};
export async function readAuditPilot(clientId:string,start:string,end:string,historyMonths:number,options:{controlPageSize?:number;maxRows?:number;maxBytes?:number;deadline?:number}={}){
 if(!auditDate(start)||!auditDate(end)||start>end)throw Error("Período da auditoria inválido.");
 const history=auditHistoryPeriod(start,historyMonths),deadline=Math.min(options.deadline??Infinity,Date.now()+210000),maxRows=options.maxRows??500,maxBytes=options.maxBytes??150000;
 const primary:AuditPageTrace[]=[],control:AuditPageTrace[]=[];
 const current=await fetchContaAzulAuditPeriod(clientId,start,end,deadline,{strict:true,onPage:p=>primary.push(p)});
 const previous=await fetchContaAzulAuditPeriod(clientId,history.start,history.end,deadline,{strict:true,onPage:p=>primary.push(p)});
 // Deliberately change page size to test offsets/duplicates rather than compare a cached first page.
 const currentControl=await fetchContaAzulAuditPeriod(clientId,start,end,deadline,{pageSize:options.controlPageSize??7,strict:true,onPage:p=>control.push(p)});
 const historyControl=await fetchContaAzulAuditPeriod(clientId,history.start,history.end,deadline,{pageSize:options.controlPageSize??7,strict:true,onPage:p=>control.push(p)});
 assertPilotReadingsMatch(current.all,currentControl.all);assertPilotReadingsMatch(previous.all,historyControl.all);
 const rows:PilotSourceRow[]=[...current.all.map(r=>({...r,period:"CURRENT" as const,ref:"CURRENT:"+r.flow+":"+r.id})),...previous.all.map(r=>({...r,period:"HISTORY" as const,ref:"HISTORY:"+r.flow+":"+r.id}))];
 if(rows.length>maxRows||Buffer.byteLength(JSON.stringify(rows),"utf8")>maxBytes)throw Error("O volume ultrapassa o limite de leitura integral. Nenhuma amostra será enviada como se fosse a base completa.");
 const settlementCoverage=await enrichPilotSettlements(clientId,rows,deadline);
 if(rows.length>maxRows||Buffer.byteLength(JSON.stringify(rows),"utf8")>maxBytes)throw Error("O volume ultrapassa o limite de leitura integral. Nenhuma amostra será enviada como se fosse a base completa.");
 return {version:AUDIT_PILOT_READING_VERSION,clientId,start,end,history,readAt:new Date().toISOString(),basis:"vencimento" as const,verified:true,hash:aiFingerprint(rows),rows,pages:{primary,control},settlementCoverage,totals:{currentPayable:pilotTotals(rows.filter(r=>r.period==="CURRENT"&&r.flow==="PAYABLE")),currentReceivable:pilotTotals(rows.filter(r=>r.period==="CURRENT"&&r.flow==="RECEIVABLE")),historyPayable:pilotTotals(rows.filter(r=>r.period==="HISTORY"&&r.flow==="PAYABLE")),historyReceivable:pilotTotals(rows.filter(r=>r.period==="HISTORY"&&r.flow==="RECEIVABLE"))},limitations:["Conferência dos títulos devolvidos pela API por vencimento; não equivale à conciliação com extrato bancário.","Situação e saldos em aberto refletem a consulta atual, não necessariamente a situação na data do fechamento.","Datas e composição de baixas são detalhadas quando disponibilizadas pela API. Baixas indisponíveis, sem data ou com múltiplos pagamentos exigem conferência específica.","Diferenças entre valor do título e pago podem decorrer de descontos, juros, multas ou ajustes; a composição da baixa e o documento precisam sustentar qualquer conclusão.","A leitura de controle usa a mesma fonte com paginação diferente. Não é uma comprovação independente contra documentos ou o sistema do banco."]};
}
