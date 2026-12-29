import {AsyncLocalStorage} from "node:async_hooks";
import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {caSafeHeaders,caSafeOperation,caUsageDay,caUsageRange} from "./usage-model";
const scope=new AsyncLocalStorage<{feature:string}>(),responseLogs=new WeakMap<Response,string>();
export const withContaAzulUsage=<T>(feature:string,work:()=>T)=>scope.run({feature},work);
type Connection={id:string;organizationId:string;clientId:string;externalTenantId:string|null};
export class McpUsageBlocked extends Error{readonly status=409;constructor(readonly code:"MCP_PAUSED"|"MCP_DAILY_LIMIT"|"MCP_CONTROL_UNAVAILABLE"){super(code==="MCP_PAUSED"?"O MCP deste cliente está pausado em Configurações → MCP Conta Azul.":code==="MCP_DAILY_LIMIT"?"O limite diário interno de chamadas MCP deste cliente foi atingido. Revise o limite em Configurações → MCP Conta Azul.":"O controle de consumo MCP está indisponível. A consulta não foi enviada.");}}
async function begin(connection:Connection,transport:"MCP"|"API",operation:string){
 const id=randomUUID(),feature=scope.getStore()?.feature||(transport==="MCP"?"MCP":operation.includes("/financeiro/")?"API_FINANCE":/categorias|centro|pessoas|produtos|servicos/.test(operation)?"API_CATALOG":"API_OTHER"),range=caUsageRange(caUsageDay());
 try{return await prisma.$transaction(async tx=>{
  if(transport==="MCP"){
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"ca-mcp-budget:"+connection.organizationId+":"+connection.clientId}))`;
   const [policy]=await tx.$queryRaw<Array<{enabled:boolean;dailyLimit:number|null}>>`SELECT enabled,"dailyLimit" FROM "ContaAzulMcpPolicy" WHERE "organizationId"=${connection.organizationId} AND "clientId"=${connection.clientId}`;
   if(policy?.enabled===false)throw new McpUsageBlocked("MCP_PAUSED");
   if(policy?.dailyLimit!==null&&policy?.dailyLimit!==undefined){const [count]=await tx.$queryRaw<Array<{used:number}>>`SELECT COUNT(*)::int AS used FROM "ContaAzulCallLog" WHERE "organizationId"=${connection.organizationId} AND "clientId"=${connection.clientId} AND transport='MCP' AND "startedAt">=${range.start} AND "startedAt"<${range.end}`;if((count?.used||0)>=policy.dailyLimit)throw new McpUsageBlocked("MCP_DAILY_LIMIT");}
  }
  await tx.$executeRaw`INSERT INTO "ContaAzulCallLog" (id,"organizationId","clientId","tenantKey",transport,operation,feature) VALUES (${id},${connection.organizationId},${connection.clientId},${connection.externalTenantId||connection.id},${transport},${caSafeOperation(transport,operation)},${feature})`;
  return id;
 },{timeout:15000});}catch(error){if(error instanceof McpUsageBlocked)throw error;if(transport==="MCP")throw new McpUsageBlocked("MCP_CONTROL_UNAVAILABLE");console.warn("ca_usage_start_unavailable");return null;}
}
/** Never records tokens, query strings, financial payloads or response bodies. */
export async function trackedContaAzulFetch(connection:Connection,transport:"MCP"|"API",operation:string,send:()=>Promise<Response>){
 const id=await begin(connection,transport,operation),started=Date.now();
 try{const response=await send();if(id){responseLogs.set(response,id);try{await prisma.$executeRaw`UPDATE "ContaAzulCallLog" SET state=${response.ok?"SUCCESS":"HTTP_ERROR"},"httpStatus"=${response.status},"finishedAt"=NOW(),"durationMs"=${Math.max(0,Date.now()-started)},limits=${JSON.stringify(caSafeHeaders(response.headers))}::jsonb WHERE id=${id}`;}catch{console.warn("ca_usage_finish_unavailable");}}return response;
 }catch(error){if(id)try{await prisma.$executeRaw`UPDATE "ContaAzulCallLog" SET state='NETWORK_ERROR',"finishedAt"=NOW(),"durationMs"=${Math.max(0,Date.now()-started)} WHERE id=${id}`;}catch{console.warn("ca_usage_finish_unavailable");}throw error;}
}
export async function markMcpToolFailure(response:Response){const id=responseLogs.get(response);if(id)try{await prisma.$executeRaw`UPDATE "ContaAzulCallLog" SET state='TOOL_ERROR' WHERE id=${id}`;}catch{console.warn("ca_usage_tool_error_unavailable");}}
