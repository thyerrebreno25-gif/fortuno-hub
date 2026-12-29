import {contaAzulRequest} from "@/modules/purchase-invoices/server/conta-azul";
import {auditDate} from "../period";
import {closingPendingTotals,type ClosingPending,type ClosingPendingRow} from "../closing-pending";
import type {AuditProgressReporter} from "../batch-progress";
type Row=Record<string,unknown>;
const record=(v:unknown):Row=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
const cents=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?Math.round(v*100):null;
const date=(v:unknown)=>auditDate(typeof v==="string"?v.slice(0,10):null);
const signature=(rows:Row[])=>JSON.stringify([...rows].sort((a,b)=>String(a.id).localeCompare(String(b.id))),(k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function windows(from:string,to:string){const result:Array<[string,string]>=[];while(from<=to){const end=new Date(from+"T12:00:00Z");end.setUTCDate(end.getUTCDate()+364);const until=end.toISOString().slice(0,10)<to?end.toISOString().slice(0,10):to;result.push([from,until]);const next=new Date(until+"T12:00:00Z");next.setUTCDate(next.getUTCDate()+1);from=next.toISOString().slice(0,10);}return result;}

/** Obligations due inside the audited interval, reconstructed at its closing. */
export async function collectClosingPending(clientId:string,start:string,end:string,options:{deadline:number;request?:typeof contaAzulRequest;pageSize?:number;onProgress?:AuditProgressReporter;scalable?:boolean}):Promise<ClosingPending>{
 if(!auditDate(start)||!auditDate(end)||start>end)throw Error("Período inválido para as pendências.");
 const request=options.request||contaAzulRequest,readAt=new Date().toISOString(),today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 if(end>today)throw Error("O fechamento das pendências não pode estar no futuro.");
 const coverageStart=start,controller=new AbortController();let failure:unknown=null;
 async function get(path:string){if(failure)throw failure;if(Date.now()>=options.deadline)throw Error("A leitura das pendências do período não terminou no tempo disponível. Nenhum total parcial foi confirmado.");return request<unknown>(clientId,path,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(Math.max(1,Math.min(20000,options.deadline-Date.now())))])});}
 async function pages(path:string,filters:Record<string,string>,size=options.pageSize??1000){const rows:Row[]=[],seen=new Set<string>();let expected:number|null=null;for(let page=1;page<=(options.scalable?100000:200);page++){
  const body=record(await get(path+"?"+new URLSearchParams({...filters,pagina:String(page),tamanho_pagina:String(size)})));
  if(!Array.isArray(body.itens)||!Number.isInteger(body.itens_totais)||Number(body.itens_totais)<0||expected!==null&&expected!==body.itens_totais)throw Error("O CA não confirmou a paginação integral das pendências.");expected=Number(body.itens_totais);
  for(const raw of body.itens){const item=record(raw),id=text(item.id);if(!id||seen.has(id))throw Error("Identificação repetida ou ausente na leitura das pendências.");seen.add(id);rows.push(item);}
  if(rows.length===expected)return rows;if(rows.length>expected||!body.itens.length)throw Error("A lista de pendências do CA ficou incompleta.");
 }throw Error("O volume de pendências excedeu a leitura integral; nenhum total parcial foi confirmado.");}
 async function parallel<T>(items:T[],work:(item:T)=>Promise<void>){let cursor=0;await Promise.allSettled(Array.from({length:Math.min(3,items.length)},async()=>{try{while(cursor<items.length&&!failure)await work(items[cursor++]);}catch(error){if(!failure)failure=error;controller.abort();throw error;}}));if(failure)throw failure;}
 const rows:ClosingPendingRow[]=[];
 for(const [flow,path,contact] of [["PAYABLE","/v1/financeiro/contas-a-pagar","fornecedor"],["RECEIVABLE","/v1/financeiro/contas-a-receber","cliente"]] as const){
  const candidates=new Map<string,Row>(),queries=windows(coverageStart,end).map(([a,b])=>({data_vencimento_de:a,data_vencimento_ate:b,status:"EM_ABERTO,ATRASADO,RECEBIDO_PARCIAL"} as Record<string,string>));
  // A title due in this interval may have been settled only after closing.
  const next=new Date(end+"T12:00:00Z");next.setUTCDate(next.getUTCDate()+1);const after=next.toISOString().slice(0,10);
  for(const [a,b] of windows(after,today))for(const [dueStart,dueEnd] of windows(start,end))queries.push({data_vencimento_de:dueStart,data_vencimento_ate:dueEnd,data_alteracao_de:a+"T00:00:00",data_alteracao_ate:b+"T23:59:59"});
  let completed=0;
  await parallel(queries,async filters=>{
   const primary=await pages(path,filters);
   // Empty windows have a complete zero-count response. Re-read populated ones.
   if(primary.length){const control=await pages(path,filters,37);if(signature(primary)!==signature(control))throw Error("As pendências mudaram durante a leitura. Sincronize novamente para confirmar o fechamento.");}
   for(const item of primary){const due=date(item.data_vencimento);if(!due)throw Error("Vencimento ausente na consulta de pendências.");if(due>=start&&due<=end){const id=String(item.id),previous=candidates.get(id);if(previous&&signature([previous])!==signature([item]))throw Error("O título mudou entre as consultas do fechamento. Sincronize novamente para confirmar os valores.");candidates.set(id,item);}}
   completed++;if(completed%10===0||completed===queries.length)await options.onProgress?.({stage:"CLOSING_PENDING",percent:45+(flow==="RECEIVABLE"?9:0)+Math.floor(9*completed/queries.length),detail:`Pendências ${flow==="PAYABLE"?"a pagar":"a receber"} de ${start} a ${end}: ${completed}/${queries.length} faixas conferidas`});
  });
  if(candidates.size>10000)throw Error("Há mais de 10 mil títulos para reconstruir no fechamento. Nenhuma amostra foi tratada como total.");
  await parallel([...candidates.values()],async item=>{
   const id=String(item.id),dueDate=date(item.data_vencimento)!,totalCents=cents(item.total),currentOpen=cents(item.nao_pago),paid=cents(item.pago);
   if(totalCents===null||currentOpen===null||paid===null||totalCents<0||currentOpen<0)throw Error("Um título não informou os valores necessários para confirmar a pendência.");
   const base={id,flow,description:text(item.descricao)||"Título sem descrição",counterparty:text(record(item[contact]).nome),dueDate,accountName:null as string|null,categories:Array.isArray(item.categorias)?item.categorias.flatMap(c=>text(record(c).nome)||[]):[],totalCents};
   if(/CANCEL|PERDID|LOST|RENEGOCIAD|RENEGOTIATED/.test(String(item.status_traduzido||item.status||"").toUpperCase())){rows.push({...base,outstandingCents:null,paidAfterClosingCents:null,reason:"A situação foi cancelada ou renegociada. O CA não confirmou a data dessa alteração para reconstruir o fechamento."});return;}
   let remaining=totalCents,afterCents=0;
   if(paid>0){
    const detail=record(await get(`/v1/financeiro/parcelas/${encodeURIComponent(id)}`));if(detail.id!==id)throw Error("O detalhe da pendência pertence a outro título.");base.accountName=text(record(detail.conta_financeira).nome);
    const settlements=Array.isArray(detail.baixas)&&detail.baixas.length?detail.baixas:await get(`/v1/financeiro/baixas?id_parcela=${encodeURIComponent(id)}`);
    if(!Array.isArray(settlements)||!settlements.length){rows.push({...base,outstandingCents:null,paidAfterClosingCents:null,reason:"As baixas não foram disponibilizadas para reconstruir o saldo na data final."});return;}
    const seen=new Set<string>();let allPrincipal=0,confirmed=true;
    for(const raw of settlements){const s=record(raw),sid=text(s.id),when=date(s.data_pagamento),composition=record(s.valor_composicao);if(!sid||seen.has(sid)||!when||s.id_parcela&&s.id_parcela!==id){confirmed=false;break;}seen.add(sid);
     const principal=cents(composition.valor_bruto)??cents(composition.valor_original);if(principal===null||principal<0){confirmed=false;break;}allPrincipal+=principal;if(when<=end)remaining-=principal;else afterCents+=principal;
    }
    // This check prevents treating interest/discount cash as title principal.
    if(!confirmed||Math.abs(totalCents-allPrincipal-currentOpen)>1||remaining< -1){rows.push({...base,outstandingCents:null,paidAfterClosingCents:null,reason:"A composição das baixas não conciliou com o principal e o saldo atual. Conferência manual necessária; valor não considerado zero."});return;}
   }else if(Math.abs(totalCents-currentOpen)>1){rows.push({...base,outstandingCents:null,paidAfterClosingCents:null,reason:"O valor original e o saldo atual divergiram sem baixas confirmadas."});return;}
   if(remaining>0)rows.push({...base,outstandingCents:remaining,paidAfterClosingCents:afterCents});
  });
 }
 rows.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.flow.localeCompare(b.flow)||a.id.localeCompare(b.id));
 return {version:1,date:end,readAt,coverageStart,rows,...closingPendingTotals(rows),limitations:[`Inclui somente títulos com vencimento entre ${start} e ${end}, ainda abertos na consulta ou com baixas posteriores ao fechamento. Vencimentos anteriores ao início ou posteriores ao fim não entram. Pagamentos posteriores não reduzem o saldo na data final auditada.`,"Reconstrução pelos títulos e baixas atualmente disponíveis no CA. Exclusões, cancelamentos, renegociações e alterações retroativas sem histórico completo não podem ser reconstituídos integralmente e exigem conferência do gestor.","Pendência de pagamento ou recebimento constitui ponto de validação, sem presumir erro financeiro. Valores sem composição confirmada ficam separados, sem serem considerados zero."]};
}
