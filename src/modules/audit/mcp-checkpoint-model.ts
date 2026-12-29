import {createHash} from "node:crypto";
export class McpReadDeferred extends Error{constructor(){super("Leitura salva. A próxima etapa continuará de onde parou.");}}
export type McpReadMemo={get:(key:string)=>{found:boolean;value:unknown};set:(key:string,value:unknown)=>Promise<void>};
export const mcpCallKey=(name:string,args:Record<string,unknown>)=>createHash("sha256").update(JSON.stringify({name,args:Object.fromEntries(Object.entries(args).sort(([a],[b])=>a.localeCompare(b)))})).digest("hex");
export function namespacedMcpMemo(memo:McpReadMemo,prefix:string):McpReadMemo{return {get:key=>memo.get(prefix+":"+key),set:(key,value)=>memo.set(prefix+":"+key,value)};}
