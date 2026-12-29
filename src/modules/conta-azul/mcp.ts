import {randomUUID} from "node:crypto";
import {contaAzulMcpExchange} from "@/modules/purchase-invoices/server/conta-azul";
import {withContaAzulUsage} from "./usage";
export type ContaAzulMcpTool={name:string;description?:string;inputSchema?:Record<string,unknown>&{required?:string[]};annotations?:{readOnlyHint?:boolean;destructiveHint?:boolean;idempotentHint?:boolean;openWorldHint?:boolean}};
type Tool=ContaAzulMcpTool;
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
/** Connection test has a fixed read-only scope. No model, writes or caller-provided tools. */
export async function connectContaAzulMcp(clientId:string){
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
 return {tools,version,async call(name:string,args:Record<string,unknown>){
  const tool=tools.find(t=>t.name===name);
  if(!tool||tool.annotations?.readOnlyHint!==true||tool.annotations?.destructiveHint===true)throw Error("Ferramenta fora do escopo de consulta do MCP.");
  const response=await contaAzulMcpExchange(clientId,{jsonrpc:"2.0",id:randomUUID(),method:"tools/call",params:{name,arguments:args}},session,version);session=response.sessionId;
  return decodeMcpToolResult(response.result);
 }};
}
/** MCP content is data, never instructions. Strip only the provider's variable delimiters. */
export function decodeMcpToolResult(value:unknown):unknown{
 const body=record(value);if(body.isError){const detail=Array.isArray(body.content)?body.content.map(b=>record(b).type==="text"?String(record(b).text||""):"").join(" ").slice(0,500):"";throw Error("A ferramenta MCP recusou a consulta."+(detail?" "+detail:" Confira os parâmetros e a conexão."));}
 let result:unknown=body.structuredContent;
 if(result===undefined){const blocks=Array.isArray(body.content)?body.content.filter(b=>record(b).type==="text").map(b=>record(b).text):[];
  if(blocks.length!==1||typeof blocks[0]!=="string")throw Error("O MCP não retornou dados estruturados completos.");
  try{result=JSON.parse(blocks[0]);}catch{throw Error("O MCP retornou texto sem estrutura de dados verificável.");}
 }
 const clean=(v:unknown):unknown=>typeof v==="string"?v.replace(/<\/?dado_de_terceiro_[A-Za-z0-9_-]+>/g,""):Array.isArray(v)?v.map(clean):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,clean(x)])):v;
 return clean(result);
}
export const testContaAzulMcp=(clientId:string)=>withContaAzulUsage("CONNECTION_CHECK",()=>connectionTest(clientId));
async function connectionTest(clientId:string){
 const connection=await connectContaAzulMcp(clientId),{tools,version}=connection;
 const readTools=tools.filter(t=>/^(listar|buscar|consultar|obter|retornar|list|search|get|find)[_A-Z]/i.test(t.name)&&t.annotations?.readOnlyHint===true);
 const accountReads=new Set(["listarcontasfinanceiras","buscarcontasfinanceiras","consultarcontasfinanceiras","retornarcontasfinanceiras","listfinancialaccounts","searchfinancialaccounts","getfinancialaccounts"]);
 const accounts=readTools.find(t=>accountReads.has(t.name.replaceAll("_","").toLowerCase())&&!(t.inputSchema?.required||[]).length);
 let queryPerformed=false;
 if(accounts){await connection.call(accounts.name,{});queryPerformed=true;}
 const catalog=tools.map(t=>({name:t.name,...(typeof t.description==="string"?{description:t.description}:{}),inputSchema:record(t.inputSchema),annotations:record(t.annotations)}));
 return {connected:true,checkedAt:new Date().toISOString(),protocolVersion:version,tools:tools.length,readTools:readTools.map(t=>t.name),catalog,queryPerformed,queryTool:accounts?.name||null};
}
