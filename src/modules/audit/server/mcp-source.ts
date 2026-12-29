import "server-only";
import {McpReadDeferred,mcpCallKey,type McpReadMemo} from "../mcp-checkpoint-model";
import {connectContaAzulMcp} from "@/modules/conta-azul/mcp";
import type {contaAzulRequest} from "@/modules/purchase-invoices/server/conta-azul";
type Row=Record<string,unknown>;
const record=(v:unknown):Row=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
export const MCP_PILOT_DOCUMENT="34825491000121";
export const mcpPilotDocument=(v:string|null|undefined)=>v?.replace(/\D/g,"")===MCP_PILOT_DOCUMENT;
const routes:Record<string,string>={
 "/v1/financeiro/contas-a-pagar":"buscarParcelasAPagarPorFiltro",
 "/v1/financeiro/contas-a-receber":"buscarParcelasAReceberPorFiltro",
 "/v1/financeiro/transferencias":"buscarTransferenciasContabeisPorFiltro",
 "/v1/financeiro/contas-financeiras":"listarContasFinanceiras",
 "/v1/financeiro/contas-financeiras/saldo-inicial":"buscarSaldosIniciaisDasContasFinanceirasPorPeriodo",
 "/v1/financeiro/eventos-financeiros/saldo-inicial":"buscarSaldosIniciaisDasContasFinanceirasPorPeriodo",
 "/v1/financeiro/baixas":"listarBaixasDaParcela",
};
/** Fixed financial read adapter; no arbitrary tool name or write method is accepted. */
export async function createAuditMcpSource(clientId:string,expectedDocument:string,deadline:number,memo?:McpReadMemo){
 if(expectedDocument.replace(/\D/g,"").length!==14)throw Error("Confirme o CNPJ do cliente antes de consultar o MCP.");
 if(memo&&Date.now()>deadline-12000)throw new McpReadDeferred();
 const connection=await connectContaAzulMcp(clientId),trace:Array<{tool:string;arguments:Row;milliseconds:number}>=[];
 let tail:Promise<unknown>=Promise.resolve();
 async function call(name:string,args:Row,signal?:AbortSignal|null){
  const work=tail.then(async()=>{
   signal?.throwIfAborted();
   const cacheable=name!=="obterEmpresaDaContaConectada"&&name!=="obterSaldoDaContaFinanceira",key=mcpCallKey(name,args),cached=cacheable?memo?.get(key):null;
   if(cached?.found)return cached.value;
   if(Date.now()>deadline-(memo?12000:0))throw new McpReadDeferred();
   const started=Date.now(),result=await connection.call(name,args);
   trace.push({tool:name,arguments:args,milliseconds:Date.now()-started});
   const root=record(result),value=Object.keys(root).length===1&&"result"in root?root.result:result;if(cacheable&&memo)await memo.set(key,value);return value;
  });tail=work.catch(()=>undefined);return work;
 }
 const company=await call("obterEmpresaDaContaConectada",{}),documents=new Set<string>();
 function findDocument(value:unknown){if(Array.isArray(value))value.forEach(findDocument);else if(value&&typeof value==="object")for(const [key,v]of Object.entries(value)){if(/^(cnpj|documento|document|cpf_cnpj)$/i.test(key)&&typeof v==="string")documents.add(v.replace(/\D/g,""));else if(v&&typeof v==="object")findDocument(v);}}
 findDocument(company);
 if(!documents.has(expectedDocument.replace(/\D/g,"")))throw Error("O MCP não confirmou o CNPJ da empresa selecionada. A leitura foi bloqueada para evitar misturar clientes.");
 const request:typeof contaAzulRequest=async<T>(id:string,path:string,init?:RequestInit):Promise<T>=>{
  if(id!==clientId||init?.method&&init.method!=="GET")throw Error("Consulta MCP fora do escopo autorizado.");init?.signal?.throwIfAborted();
  const url=new URL(path,"https://api-v2.contaazul.com");let tool=routes[url.pathname],fixed:Row={};
  const parcel=url.pathname.match(/^\/v1\/financeiro\/parcelas\/([^/]+)$/),balance=url.pathname.match(/^\/v1\/(?:conta-financeira|financeiro\/contas-financeiras)\/([^/]+)\/saldo-atual$/),legacyBaixas=url.pathname.match(/^\/v1\/financeiro\/eventos-financeiros\/parcelas\/([^/]+)\/baixa$/);
  if(parcel){tool="obterParcelaPorId";fixed={id:decodeURIComponent(parcel[1])};}
  if(balance){tool="obterSaldoDaContaFinanceira";fixed={id_conta_financeira:decodeURIComponent(balance[1])};}
  if(legacyBaixas){tool="listarBaixasDaParcela";fixed={id_parcela:decodeURIComponent(legacyBaixas[1])};}
  if(url.pathname.includes("/eventos-financeiros/contas-a-")){
   tool=url.pathname.includes("contas-a-pagar")?"buscarParcelasAPagarPorFiltro":"buscarParcelasAReceberPorFiltro";
   const a=url.searchParams.get("data_pagamento_de"),b=url.searchParams.get("data_pagamento_ate");
   if(!a||!b)throw Error("Reconstrução sem intervalo de pagamento.");
   url.searchParams.delete("data_vencimento_de");url.searchParams.delete("data_vencimento_ate");url.searchParams.set("data_alteracao_de",a+"T00:00:00");url.searchParams.set("data_alteracao_ate",b+"T23:59:59");
  }
  if(!tool)throw Error("O MCP não oferece esta consulta no escopo financeiro do piloto.");
  const schema=record(connection.tools.find(t=>t.name===tool)?.inputSchema),properties=record(schema.properties),args:Row={...fixed};
  for(const [key,value]of url.searchParams){const definition=record(properties[key]);if(!Object.keys(definition).length)throw Error(`Filtro não suportado pelo MCP: ${key}.`);args[key]=definition.type==="integer"?Number(value):definition.type==="boolean"?value==="true":definition.type==="array"?value.split(","):value;
   if(typeof args[key]==="number"&&(definition.maximum!==undefined&&Number(args[key])>Number(definition.maximum)||definition.minimum!==undefined&&Number(args[key])<Number(definition.minimum)))throw Error("Paginação fora do limite do MCP.");
  }
  for(const key of Array.isArray(schema.required)?schema.required:[])if(typeof key==="string"&&args[key]===undefined)throw Error("Parâmetro obrigatório ausente no MCP.");
  return await call(tool,args,init?.signal) as T;
 };
 return {request,call,company,trace,catalog:connection.tools.map(t=>({name:t.name,description:t.description,readOnly:t.annotations?.readOnlyHint===true,parameters:Object.keys(record(t.inputSchema?.properties)),required:t.inputSchema?.required||[]}))};
}
