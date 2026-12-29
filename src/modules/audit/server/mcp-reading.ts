import "server-only";
import {aiFingerprint} from "@/modules/ai/artifacts";
import {withContaAzulUsage} from "@/modules/conta-azul/usage";
import {McpReadDeferred,namespacedMcpMemo,type McpReadMemo} from "../mcp-checkpoint-model";
import {createAuditMcpSource} from "./mcp-source";
import {readDirectAuditStatement} from "./direct-reading";
import {dailyPreparedReading} from "./daily-collection";
import {collectDirectMovements} from "./direct-movements";
import {brazilToday,nextDay} from "@/modules/document-imports/account-balance";
import type {AuditAccountBalance} from "../transitory-accounts";
import type {AuditProgressReporter} from "../batch-progress";
import {auditDate} from "../period";
import type {PilotReading} from "./pilot-reading";
type Scope={id:string;document:string;identity:string;organizationId:string};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export async function readMcpAuditStatement(client:Scope,start:string,end:string,deadline:number,memo:McpReadMemo,onProgress?:AuditProgressReporter):Promise<PilotReading>{
 const saved=memo.get("stage:movements");if(saved.found)return saved.value as PilotReading;
 return withContaAzulUsage("AUDIT_MCP",async()=>{try{
  const source=await createAuditMcpSource(client.id,client.document,deadline,namespacedMcpMemo(memo,"movements"));
  const reading=await dailyPreparedReading(client.organizationId,client.id,start,end,client.identity,deadline,{request:source.request,mcp:true})||await readDirectAuditStatement(client.id,start,end,{deadline,request:source.request,pageSize:100,scalable:true,onProgress});
  const started=memo.get("session:started");if(started.found&&typeof started.value==="string"&&Date.parse(started.value)<Date.parse(reading.readAt))reading.readAt=started.value;
  reading.sourceIdentity=client.identity;reading.analysisContext={...record(reading.analysisContext),transport:"MCP",mcpRead:{companyVerified:true,completedAt:new Date().toISOString(),callsThisStep:source.trace.length}};
  await memo.set("stage:movements",reading);return reading;
 }catch(error){if(Date.now()>deadline-12000&&!(error&&typeof error==="object"&&"status"in error))throw new McpReadDeferred();throw error;}});
}
async function mcpPages(source:Awaited<ReturnType<typeof createAuditMcpSource>>,clientId:string,path:string,filters:Record<string,string>={}){
 const result:Record<string,unknown>[]=[],ids=new Set<string>();let total:number|null=null;
 for(let page=1;page<=100000;page++){
  const body=await source.request<unknown>(clientId,path+"?"+new URLSearchParams({...filters,pagina:String(page),tamanho_pagina:"100"}));
  const root=record(body),rows=Array.isArray(body)?body:root.itens;
  if(!Array.isArray(rows))throw Error("O MCP não confirmou a lista financeira completa.");
  if(!Array.isArray(body)){if(!Number.isInteger(root.itens_totais)||Number(root.itens_totais)<0||total!==null&&total!==root.itens_totais)throw Error("A lista financeira mudou durante a leitura.");total=Number(root.itens_totais);}
  for(const item of rows){const row=record(item),id=String(row.id||aiFingerprint(row));if(!id||ids.has(id))throw Error("Identificador ausente ou repetido na lista financeira.");ids.add(id);result.push(row);}
  if(total!==null?result.length===total:rows.length<100)return result;
  if(!rows.length||total!==null&&result.length>total)throw Error("Lista financeira incompleta.");
 }throw Error("A paginação financeira não terminou.");
}
export async function readMcpClosingBalances(client:Scope,date:string,deadline:number,memo:McpReadMemo):Promise<AuditAccountBalance[]>{
 const saved=memo.get("stage:balances");if(saved.found)return saved.value as AuditAccountBalance[];
 return withContaAzulUsage("AUDIT_MCP",async()=>{
  const initialSource=await createAuditMcpSource(client.id,client.document,deadline,namespacedMcpMemo(memo,"accounts"));
  const accounts=await mcpPages(initialSource,client.id,"/v1/financeiro/contas-financeiras",{apenas_ativo:"false",esconde_conta_digital:"false",mostrar_caixinha:"true"});
  const today=brazilToday(),checkedAt=new Date().toISOString();
  if(date>=today)return accounts.map(a=>({id:String(a.id),name:String(a.nome),type:String(a.tipo||""),date,checkedAt,reference:"CLOSING",method:"UNAVAILABLE",balanceCents:null,reason:"O dia ainda não encerrou."}));
  const current=new Map<string,number>();
  for(const account of accounts){if(typeof account.nome!=="string")throw Error("Conta MCP sem nome.");const response=record(await initialSource.call("obterSaldoDaContaFinanceira",{id_conta_financeira:String(account.id)}));if(typeof response.saldo_atual!=="number"||!Number.isFinite(response.saldo_atual))throw Error("Saldo atual não confirmado pelo MCP.");current.set(String(account.id),Math.round(response.saldo_atual*100));}
  // One complete subsequent cash stream serves every account, instead of rereading it per bank.
  const balanceKey=aiFingerprint({date,today,balances:[...current]}),subsequentMemo=namespacedMcpMemo(memo,"closing:"+balanceKey);
  const source=await createAuditMcpSource(client.id,client.document,deadline,subsequentMemo);
  const from=nextDay(date),stage=subsequentMemo.get("cash");
  const cash=stage.found?stage.value as Awaited<ReturnType<typeof collectDirectMovements>>:await collectDirectMovements(client.id,from,today,{historyStart:from,deadline,request:source.request,pageSize:100,scalable:true,verify:true});
  if(!stage.found)await subsequentMemo.set("cash",cash);
  if(cash.movements.some(r=>!r.accountId))throw Error("Há movimentos sem conta financeira confirmada. Confira o fechamento manualmente.");
  const deltas=new Map<string,number>();for(const row of cash.movements)deltas.set(row.accountId!, (deltas.get(row.accountId!)||0)+Math.round(row.amount*100));
  const openings=await mcpPages(source,client.id,"/v1/financeiro/contas-financeiras/saldo-inicial",{data_inicio:from+"T00:00:00",data_fim:today+"T23:59:59"});
  for(const row of openings){if(typeof row.id_conta_financeira!=="string"||typeof row.saldo_inicial!=="number"||!["RECEITA","DESPESA"].includes(String(row.tipo))||typeof row.data_competencia!=="string"||!auditDate(row.data_competencia.slice(0,10)))throw Error("Saldo inicial sem conta, data ou valor confirmado.");if(row.data_competencia.slice(0,10)<from||row.data_competencia.slice(0,10)>today)continue;deltas.set(row.id_conta_financeira,(deltas.get(row.id_conta_financeira)||0)+(row.tipo==="DESPESA"?-1:1)*Math.abs(Math.round(row.saldo_inicial*100)));}
  const balances:AuditAccountBalance[]=[];
  for(const account of accounts){const id=String(account.id),result=record(await source.call("obterSaldoDaContaFinanceira",{id_conta_financeira:id})),value=typeof result.saldo_atual==="number"&&Number.isFinite(result.saldo_atual)?Math.round(result.saldo_atual*100):null;if(value===null||value!==current.get(id)||brazilToday()!==today)throw Error("O saldo mudou durante a conferência. Sincronize novamente antes de concluir.");balances.push({id,name:String(account.nome),type:String(account.tipo||""),date,checkedAt,reference:"CLOSING",method:"RECONSTRUCTED",balanceCents:value-(deltas.get(id)||0)});}
  await memo.set("stage:balances",balances);return balances;
 });
}
