import {fetchContaAzulAuditPeriod,type AuditPageTrace} from "./conta-azul-financial-source";
import {auditHistoryPeriod} from "../period";
import {assertPilotReadingsMatch,pilotTotals,type PilotSourceRow} from "../pilot-model";
import {aiFingerprint} from "@/modules/ai/artifacts";
import {AUDIT_PILOT_READING_VERSION} from "../pilot-policy";
import {enrichPilotSettlements} from "./pilot-settlements";
import {auditDate} from "../period";
import type {AuditProgressReporter} from "../batch-progress";
export type PilotReading=Omit<Awaited<ReturnType<typeof readAuditPilot>>,"basis">&{basis:"vencimento"|"movimentacao";sourceIdentity?:string;documentEntries?:Array<Record<string,unknown>&{ref:string}>;segment?:{index:number;count:number;totalRows:number};analysisContext?:unknown};
export async function readAuditPilot(clientId:string,start:string,end:string,historyMonths:number,options:{controlPageSize?:number;maxRows?:number;maxBytes?:number;deadline?:number;onProgress?:AuditProgressReporter}={}){
 if(!auditDate(start)||!auditDate(end)||start>end)throw Error("Período da auditoria inválido.");
 const history=auditHistoryPeriod(start,historyMonths),deadline=Math.min(options.deadline??Infinity,Date.now()+210000),maxRows=options.maxRows??500,maxBytes=options.maxBytes??150000;
 const primary:AuditPageTrace[]=[],control:AuditPageTrace[]=[];
 const read=async(from:string,to:string,stage:string,label:string,base:number,weight:number,traces:AuditPageTrace[],pageSize?:number)=>{
  const streams=new Map<string,number>(),windows=Math.ceil((1+(+new Date(to)-+new Date(from))/86400000)/365);
  await options.onProgress?.({stage,percent:base,detail:label});
  const result=await fetchContaAzulAuditPeriod(clientId,from,to,deadline,{strict:true,pageSize,onPage:async p=>{
   traces.push(p);streams.set(`${p.flow}:${p.start}:${p.end}`,p.expected?Math.min(1,p.page*p.pageSize/p.expected):1);
   await options.onProgress?.({stage,percent:base+Math.floor(weight*[...streams.values()].reduce((s,n)=>s+n,0)/(2*windows)),detail:`${label} · ${traces.length} páginas recebidas`});
  }});
  await options.onProgress?.({stage,percent:base+weight,detail:`${label} concluída`});return result;
 };
 const current=await read(start,end,"SOURCE_CURRENT","Leitura do período",0,15,primary);
 const previous=await read(history.start,history.end,"SOURCE_HISTORY","Leitura do histórico",15,15,primary);
 // Deliberately change page size to test offsets/duplicates rather than compare a cached first page.
 const currentControl=await read(start,end,"VERIFY_CURRENT","Conferência do período",30,10,control,options.controlPageSize??7);
 const historyControl=await read(history.start,history.end,"VERIFY_HISTORY","Conferência do histórico",40,10,control,options.controlPageSize??7);
 assertPilotReadingsMatch(current.all,currentControl.all);assertPilotReadingsMatch(previous.all,historyControl.all);
 const rows:PilotSourceRow[]=[...current.all.map(r=>({...r,period:"CURRENT" as const,ref:"CURRENT:"+r.flow+":"+r.id})),...previous.all.map(r=>({...r,period:"HISTORY" as const,ref:"HISTORY:"+r.flow+":"+r.id}))];
 if(rows.length>maxRows||Buffer.byteLength(JSON.stringify(rows),"utf8")>maxBytes)throw Error("O volume ultrapassa o limite de leitura integral. Nenhuma amostra será enviada como se fosse a base completa.");
 await options.onProgress?.({stage:"SETTLEMENTS",percent:50,detail:"Conferindo baixas e pagamentos"});
 const settlementCoverage=await enrichPilotSettlements(clientId,rows,deadline,options.onProgress);
 await options.onProgress?.({stage:"SETTLEMENTS",percent:65,detail:"Leitura e conferência dos títulos concluídas"});
 if(rows.length>maxRows||Buffer.byteLength(JSON.stringify(rows),"utf8")>maxBytes)throw Error("O volume ultrapassa o limite de leitura integral. Nenhuma amostra será enviada como se fosse a base completa.");
 return {version:AUDIT_PILOT_READING_VERSION,clientId,start,end,history,readAt:new Date().toISOString(),basis:"vencimento" as const,verified:true,hash:aiFingerprint(rows),rows,pages:{primary,control},settlementCoverage,totals:{currentPayable:pilotTotals(rows.filter(r=>r.period==="CURRENT"&&r.flow==="PAYABLE")),currentReceivable:pilotTotals(rows.filter(r=>r.period==="CURRENT"&&r.flow==="RECEIVABLE")),historyPayable:pilotTotals(rows.filter(r=>r.period==="HISTORY"&&r.flow==="PAYABLE")),historyReceivable:pilotTotals(rows.filter(r=>r.period==="HISTORY"&&r.flow==="RECEIVABLE"))},limitations:["Conferência dos títulos devolvidos pela API por vencimento; não equivale à conciliação com extrato bancário.","Situação e saldos em aberto refletem a consulta atual, não necessariamente a situação na data do fechamento.","Datas e composição de baixas são detalhadas quando disponibilizadas pela API. Baixas indisponíveis, sem data ou com múltiplos pagamentos exigem conferência específica.","Diferenças entre valor do título e pago podem decorrer de descontos, juros, multas ou ajustes; a composição da baixa e o documento precisam sustentar qualquer conclusão.","A leitura de controle usa a mesma fonte com paginação diferente. Não é uma comprovação independente contra documentos ou o sistema do banco."]};
}
