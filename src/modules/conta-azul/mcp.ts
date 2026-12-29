import {randomUUID} from "node:crypto";
import {contaAzulMcpExchange} from "@/modules/purchase-invoices/server/conta-azul";
export type ContaAzulMcpTool={name:string;description?:string;inputSchema?:Record<string,unknown>&{required?:string[]};annotations?:{readOnlyHint?:boolean;destructiveHint?:boolean;idempotentHint?:boolean;openWorldHint?:boolean}};
type Tool=ContaAzulMcpTool;
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
/** Connection test has a fixed read-only scope. No model, writes or caller-provided tools. */
export async function testContaAzulMcp(clientId:string){
 const initial=await contaAzulMcpExchange(clientId,{jsonrpc:"2.0",id:randomUUID(),method:"initialize",params:{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"Fortuno Hub",version:"1.0.0"}}});
 const version=record(initial.result).protocolVersion;if(typeof version!=="string")throw Error("O MCP não confirmou a versão da conexão.");
 let session=initial.sessionId;
 await contaAzulMcpExchange(clientId,{jsonrpc:"2.0",method:"notifications/initialized"},session,version);
 const tools:Tool[]=[];let cursor:unknown;
 for(let page=0;page<20;page++){
  const response=await contaAzulMcpExchange(clientId,{jsonrpc:"2.0",id:randomUUID(),method:"tools/list",params:typeof cursor==="string"?{cursor}:{}},session,version);session=response.sessionId;
  const body=record(response.result);if(!Array.isArray(body.tools))throw Error("O MCP não retornou a lista de ferramentas.");
  tools.push(...body.tools.filter((t):t is Tool=>!!t&&typeof t==="object"&&typeof t.name==="string"));cursor=body.nextCursor;if(!cursor)break;if(page===19)throw Error("A listagem de ferramentas do MCP não terminou.");
 }
 const readTools=tools.filter(t=>/^(listar|buscar|consultar|obter|retornar|list|search|get|find)[_A-Z]/i.test(t.name)&&t.annotations?.readOnlyHint!==false);
 const accountReads=new Set(["listarcontasfinanceiras","buscarcontasfinanceiras","consultarcontasfinanceiras","retornarcontasfinanceiras","listfinancialaccounts","searchfinancialaccounts","getfinancialaccounts"]);
 const accounts=readTools.find(t=>accountReads.has(t.name.replaceAll("_","").toLowerCase())&&!(t.inputSchema?.required||[]).length);
 let queryPerformed=false;
 if(accounts){const result=record((await contaAzulMcpExchange(clientId,{jsonrpc:"2.0",id:randomUUID(),method:"tools/call",params:{name:accounts.name,arguments:{}}},session,version)).result);if(result.isError)throw Error("O MCP conectou, mas a consulta de contas financeiras falhou.");queryPerformed=true;}
 const catalog=tools.map(t=>({name:t.name,...(typeof t.description==="string"?{description:t.description}:{}),inputSchema:record(t.inputSchema),annotations:record(t.annotations)}));
 return {connected:true,checkedAt:new Date().toISOString(),protocolVersion:version,tools:tools.length,readTools:readTools.map(t=>t.name),catalog,queryPerformed,queryTool:accounts?.name||null};
}
