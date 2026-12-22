import {contaAzulRequest} from "@/modules/purchase-invoices/server/conta-azul";
import {auditDate} from "../period";
import type {AuditMovement} from "../types";
type Row=Record<string,unknown>;
export type DirectMovement=AuditMovement&{sourceKind:"SETTLEMENT"|"OPEN"|"TRANSFER";sourceId:string;parcelId:string|null;accountId:string|null};
const record=(v:unknown):Row=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
function value(v:unknown,label:string){if(typeof v!=="number"||!Number.isFinite(v))throw Error(`O CA não informou ${label}; a coleta não foi considerada completa.`);return Math.round(v*100)/100;}
function day(v:unknown,label:string){const date=auditDate(typeof v==="string"?v.slice(0,10):null);if(!date)throw Error(`O CA não informou ${label}; a coleta não foi considerada completa.`);return date;}
const status=(r:Row)=>String(r.status_traduzido||r.status||"").toUpperCase();
const excluded=(r:Row)=>/CANCEL|PERDID|LOST|RENEGOCIAD|RENEGOTIATED/.test(status(r));
const categories=(r:Row)=>Array.isArray(r.categorias)?r.categorias.map(v=>text(record(v).nome)).filter((v):v is string=>!!v):[];
function windows(start:string,end:string){const result:Array<[string,string]>=[];for(let from=start;from<=end;){const d=new Date(from+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+364);const to=d.toISOString().slice(0,10)<end?d.toISOString().slice(0,10):end;result.push([from,to]);d.setTime(+new Date(to+"T12:00:00Z")+86400000);from=d.toISOString().slice(0,10);}return result;}
/** Read-only diagnostic collection. It is not released to AI until reconciled with the original CA report. */
export async function collectDirectMovements(clientId:string,start:string,end:string,options:{request?:typeof contaAzulRequest;now?:Date;deadline?:number}={}){
 if(!auditDate(start)||!auditDate(end)||start>end)throw Error("Período inválido para coleta dos movimentos.");
 const now=options.now||new Date(),today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 if(end>today||+new Date(end)-+new Date(start)>366*86400000)throw Error("Selecione um período encerrado de até 12 meses.");
 const from=new Date(Date.UTC(Number(start.slice(0,4)),Number(start.slice(5,7))-2,1,12)).toISOString().slice(0,10),deadline=options.deadline??Date.now()+230000;
 const request=options.request||contaAzulRequest,trace:Array<{path:string;page:number;received:number;total:number}>=[];
 async function get(path:string){if(Date.now()>=deadline)throw Error("Tempo de coleta esgotado; a base ficou pendente de conferência.");return request<unknown>(clientId,path,{signal:AbortSignal.timeout(Math.max(1,Math.min(20000,deadline-Date.now())))});}
 async function pages(path:string,filters:Record<string,string>){const result:Row[]=[],ids=new Set<string>();let expected:number|null=null;for(let page=1;page<=40;page++){
  const body=record(await get(path+"?"+new URLSearchParams({...filters,pagina:String(page),tamanho_pagina:"1000"}))),items=body.itens,total=body.itens_totais;
  if(!Array.isArray(items)||typeof total!=="number"||!Number.isInteger(total)||total<0||expected!==null&&expected!==total)throw Error("O CA não confirmou uma paginação estável dos movimentos.");expected=total;
  for(const item of items){const row=record(item),id=text(row.id);if(!id||ids.has(id))throw Error("A consulta do CA repetiu ou omitiu um identificador.");ids.add(id);result.push(row);}
  trace.push({path:path+"?"+new URLSearchParams(filters),page,received:items.length,total});
  if(result.length===total)return result;if(result.length>total||!items.length)throw Error("A consulta do CA retornou uma página incompleta.");
 }throw Error("Volume acima do limite da coleta integral; nenhum recorte será tratado como completo.");}
 const rows:DirectMovement[]=[],seen=new Set<string>();
 function push(input:Omit<DirectMovement,"id"|"monthKey"|"sourcePage"|"sourceText">){if(input.date<from||input.date>end)return;const id=`CA:${input.sourceKind}:${input.sourceId}`;if(seen.has(id))throw Error("Um movimento foi retornado mais de uma vez pelas fontes do CA.");seen.add(id);rows.push({...input,id,monthKey:input.date.slice(0,7),sourcePage:1,sourceText:`${id} · ${input.date} · ${input.description} · ${input.amount}`});}
 for(const [kind,sign,contact] of [["contas-a-pagar",-1,"fornecedor"],["contas-a-receber",1,"cliente"]] as const){
  const candidates=new Map<string,Row>(),path="/v1/financeiro/"+kind;
  for(const [a,b] of windows(from,end))for(const item of await pages(path,{data_vencimento_de:a,data_vencimento_ate:b}))candidates.set(String(item.id),item);
  // Payment discovery has no due-date filter: a payment in the selected month may belong to another due month.
  for(const [a,b] of windows(from,today))for(const [p,q] of windows(from,end))for(const item of await pages(path,{data_alteracao_de:a+"T00:00:00",data_alteracao_ate:b+"T23:59:59",data_pagamento_de:p,data_pagamento_ate:q}))candidates.set(String(item.id),item);
  if(candidates.size>1500)throw Error("Muitas parcelas para confirmar todas as baixas neste ciclo. Nenhuma amostra foi liberada à IA.");
  let index=0;const entries=[...candidates.values()];
  await Promise.all(Array.from({length:Math.min(3,entries.length)},async()=>{while(index<entries.length){
   const item=entries[index++];if(excluded(item))continue;
   const parcelId=String(item.id),paid=value(item.pago,"o valor pago da parcela"),outstanding=value(item.nao_pago,"o saldo em aberto da parcela"),description=text(item.descricao);
   if(!description)throw Error("Parcela sem descrição na coleta direta do CA.");
   const due=day(item.data_vencimento,"o vencimento da parcela"),detail=record(await get(`/v1/financeiro/parcelas/${encodeURIComponent(parcelId)}`));
   if(detail.id!==parcelId)throw Error("O detalhe do CA não corresponde à parcela solicitada.");
   const account=record(detail.conta_financeira),event=record(detail.evento),competence=item.data_competencia||event.data_competencia;
   const base={description,counterparty:text(record(item[contact]).nome),category:categories(item)[0]||null,categories:categories(item),competenceDate:competence?day(competence,"a competência do lançamento"):null,balance:null,parcelId};
   if(paid>0){let settlements=detail.baixas;if(!Array.isArray(settlements)||!settlements.length)settlements=await get(`/v1/financeiro/baixas?id_parcela=${encodeURIComponent(parcelId)}`);
    if(!Array.isArray(settlements)||!settlements.length)throw Error("Uma parcela paga não retornou suas baixas. A coleta direta ficou incompleta.");
    for(const raw of settlements){const settlement=record(raw);if(settlement.id_parcela&&settlement.id_parcela!==parcelId)throw Error("A baixa foi vinculada a outra parcela.");if(settlement.origem==="TRANSFERENCIA"||settlement.origem==="SALDO_CONTA_BANCARIA")continue;
     const sourceId=text(settlement.id);if(!sourceId)throw Error("Baixa sem identificador no CA.");const date=day(settlement.data_pagamento,"a data efetiva da baixa");if(date<from||date>end)continue;
     const bank=record(settlement.conta_financeira),amount=value(record(settlement.valor_composicao).valor_liquido,"o valor líquido da baixa");
     push({...base,date,amount:sign*Math.abs(amount),accountName:text(bank.nome),accountId:text(bank.id),situation:"QUITADO",sourceKind:"SETTLEMENT",sourceId});
    }
   }
   if(outstanding>0&&due>=from&&due<=end)push({...base,date:due,amount:sign*Math.abs(outstanding),accountName:text(account.nome),accountId:text(account.id)||text(detail.id_conta_financeira),situation:status(item),sourceKind:"OPEN",sourceId:parcelId});
  }}));
 }
 for(const [a,b] of windows(from,end))for(const transfer of await pages("/v1/financeiro/transferencias",{data_inicio:a,data_fim:b})){
  const id=text(transfer.id);if(!id)throw Error("Transferência sem identificador no CA.");
  for(const [legName,sign] of [["origem",-1],["destino",1]] as const){const leg=record(transfer[legName]),bank=record(leg.conta_financeira),date=day(leg.data||transfer.data,"a data da transferência");
   push({date,description:text(transfer.descricao)||"Transferência entre contas",counterparty:null,category:null,categories:[],competenceDate:null,accountName:text(bank.nome),accountId:text(bank.id),amount:sign*Math.abs(value(record(leg.composicao_valor).valor_liquido,"o valor da transferência")),balance:null,situation:"TRANSFERIDO",sourceKind:"TRANSFER",sourceId:`${id}:${legName}`,parcelId:null});
  }
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {clientId,start,end,historyStart:from,collectedAt:now.toISOString(),verified:false as const,basis:"movimentacao" as const,movements:rows.filter(r=>r.date>=start),historyMovements:rows.filter(r=>r.date<start),trace,limitations:["Coleta direta de baixas, parcelas em aberto e transferências. A equivalência com o Extrato de Movimentações original ainda precisa ser validada antes de liberar a IA.","A descoberta de pagamentos inclui alterações até a data da coleta, sem restringir o vencimento ao período auditado."]};
}
