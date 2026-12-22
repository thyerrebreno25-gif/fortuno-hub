import {contaAzulRequest} from "@/modules/purchase-invoices/server/conta-azul";
import {auditDate} from "../period";
import type {PilotSourceRow,PilotSettlement} from "../pilot-model";
import type {AuditProgressReporter} from "../batch-progress";
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export async function enrichPilotSettlements(clientId:string,rows:PilotSourceRow[],deadline:number,onProgress?:AuditProgressReporter){
 let queried=0,processed=0;const total=rows.filter(r=>r.paid>0).length;
 for(const row of rows){
  if(row.paid<=0){row.settlements={state:"NOT_APPLICABLE",records:[]};continue;}
  if(Date.now()>=deadline){row.settlements={state:"UNAVAILABLE",records:[],reason:"Tempo disponível para detalhar baixas esgotado."};continue;}
  queried++;
  try{
   const body=await contaAzulRequest<unknown>(clientId,`/v1/financeiro/baixas?id_parcela=${encodeURIComponent(row.id)}`,{signal:AbortSignal.timeout(Math.max(1,Math.min(15000,deadline-Date.now())))});
   if(!Array.isArray(body)||!body.length)throw Error("Baixas não retornadas pela API.");
   const records:PilotSettlement[]=body.map(value=>{
    const item=record(value);if(typeof item.id!=="string"||!item.id||item.id_parcela&&item.id_parcela!==row.id)throw Error("A baixa não pôde ser vinculada à parcela solicitada.");
    const composition=Object.fromEntries(Object.entries(record(item.valor_composicao)).filter((entry):entry is [string,number]=>typeof entry[1]==="number"&&Number.isFinite(entry[1])));
    return {id:item.id,date:auditDate(typeof item.data_pagamento==="string"?item.data_pagamento.slice(0,10):null),composition};
   });
   if(new Set(records.map(r=>r.id)).size!==records.length)throw Error("Baixas duplicadas na resposta da API.");
   row.settlements={state:"AVAILABLE",records};
   const dates=records.map(r=>r.date);if(dates.every(Boolean)&&new Set(dates).size===1)row.paymentDate=dates[0];
  }catch{row.settlements={state:"UNAVAILABLE",records:[],reason:"As baixas desta parcela não puderam ser confirmadas pela API. Conferir comprovante."};}
  processed++;await onProgress?.({stage:"SETTLEMENTS",percent:50+Math.floor(15*processed/Math.max(1,total)),detail:`Baixas verificadas: ${processed} de ${total}`});
 }
 return {queried,available:rows.filter(r=>r.settlements?.state==="AVAILABLE").length,unavailable:rows.filter(r=>r.settlements?.state==="UNAVAILABLE").length,notApplicable:rows.filter(r=>r.settlements?.state==="NOT_APPLICABLE").length,datedRows:rows.filter(r=>r.paymentDate).length,withComposition:rows.filter(r=>r.settlements?.records.some(s=>Object.keys(s.composition).length>0)).length};
}
