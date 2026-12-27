/** Parse only the requested JSON-RPC response, including Streamable HTTP SSE. */
export function parseMcpResponse(text:string,id:string|number|undefined){
 let messages:unknown[]=[];
 try{const value:unknown=JSON.parse(text);messages=Array.isArray(value)?value:[value];}catch{
  messages=text.split(/\r?\n\r?\n/).flatMap(event=>{const data=event.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trimStart()).join("\n");try{return data?[JSON.parse(data) as unknown]:[];}catch{return [];}});
 }
 if(id===undefined)return null;
 const match=messages.find((v):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&"id" in v&&v.id===id);
 if(!match||match.jsonrpc!=="2.0")throw Error("O MCP não confirmou a resposta da consulta.");
 if(match.error)throw Error("O MCP recusou a consulta. Confira a liberação do aplicativo e as permissões da empresa.");
 return match.result;
}
