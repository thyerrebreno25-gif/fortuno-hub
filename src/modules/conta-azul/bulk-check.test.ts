import {expect,it,vi} from "vitest";
import {checkAllMcpConnections,mcpCheckTotals,type McpCheckClient,type McpCheckResult} from "./bulk-check";
const client=(id:string):McpCheckClient=>({id,name:id,document:"12345678000190",connected:true,policy:{enabled:true}});
const ok={ok:true,status:200,body:{connected:true}};
it("checks every page's clients sequentially and continues after an individual provider failure",async()=>{
 const clients=Array.from({length:31},(_,i)=>client(String(i))),results:McpCheckResult[]=[],check=vi.fn(async(id:string)=>id==="1"?{ok:false,status:502,body:{error:"Conexão não confirmada"}}:ok);
 await checkAllMcpConnections(clients,{check,stopped:()=>false,onResult:r=>results.push(r)});
 expect(check.mock.calls.map(c=>c[0])).toEqual(clients.map(c=>c.id));expect(results.filter(r=>r.state==="SUCCESS")).toHaveLength(30);expect(results.filter(r=>r.state==="FAILED")).toHaveLength(1);
 expect(results.map(r=>r.state).slice(0,6)).toEqual(["CHECKING","SUCCESS","CHECKING","FAILED","CHECKING","SUCCESS"]);
});
it("does not send requests for disconnected, paused or undocumented clients",async()=>{
 const check=vi.fn().mockResolvedValue(ok),results:McpCheckResult[]=[];
 await checkAllMcpConnections([{...client("disconnected"),connected:false},{...client("paused"),policy:{enabled:false}},{...client("no-document"),document:null},client("ready")],{check,stopped:()=>false,onResult:r=>results.push(r)});
 expect(check).toHaveBeenCalledExactlyOnceWith("ready");expect(results.filter(r=>r.state==="SKIPPED")).toHaveLength(3);
});
it("honors provider retry time and bounds automatic retries per client",async()=>{
 let now=1000;const wait=vi.fn(async(ms:number)=>{now+=ms;}),check=vi.fn().mockResolvedValue({ok:false,status:429,body:{retryAt:new Date(4000).toISOString(),error:"Aguardar"}}),results:McpCheckResult[]=[];
 await checkAllMcpConnections([client("one")],{check,wait,now:()=>now,stopped:()=>false,onResult:r=>results.push(r)});
 expect(check).toHaveBeenCalledTimes(3);expect(wait).toHaveBeenCalled();expect(now).toBeGreaterThanOrEqual(4000);expect(results.at(-1)?.state).toBe("FAILED");
});
it("stops between clients, preserving the completed client's result",async()=>{
 let stopped=false;const check=vi.fn(async()=>{stopped=true;return ok;}),results:McpCheckResult[]=[];
 await checkAllMcpConnections([client("one"),client("two")],{check,stopped:()=>stopped,onResult:r=>results.push(r)});
 expect(check).toHaveBeenCalledExactlyOnceWith("one");expect(results.at(-1)?.state).toBe("SUCCESS");expect(results.some(r=>r.clientId==="two")).toBe(false);
});
it("does not retry or process further clients after session or permission loss",async()=>{
 const check=vi.fn().mockResolvedValue({ok:false,status:403,body:{error:"Forbidden"}}),results:McpCheckResult[]=[];
 await checkAllMcpConnections([client("one"),client("two")],{check,stopped:()=>false,onResult:r=>results.push(r)});expect(check).toHaveBeenCalledTimes(1);expect(results.at(-1)?.state).toBe("FAILED");
});
it("can cancel while waiting for the provider and never sends the retry",async()=>{
 let stopped=false;const check=vi.fn().mockResolvedValue({ok:false,status:503,body:{retryAt:new Date(10000).toISOString()}}),results:McpCheckResult[]=[];
 await checkAllMcpConnections([client("one")],{check,now:()=>1000,wait:async()=>{stopped=true;},stopped:()=>stopped,onResult:r=>results.push(r)});expect(check).toHaveBeenCalledTimes(1);expect(results.at(-1)?.state).toBe("SKIPPED");
});
it("keeps internal daily-limit blocks distinct from provider failures",async()=>{
 const results:McpCheckResult[]=[];await checkAllMcpConnections([client("one")],{check:async()=>({ok:false,status:409,body:{code:"MCP_DAILY_LIMIT",error:"Teto atingido"}}),stopped:()=>false,onResult:r=>results.push(r)});expect(mcpCheckTotals([results.at(-1)!])).toEqual({total:1,finished:1,success:0,failed:0,skipped:1});
});
