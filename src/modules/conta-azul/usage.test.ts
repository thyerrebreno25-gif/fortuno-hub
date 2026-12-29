import {beforeEach,expect,it,vi} from "vitest";
const db=vi.hoisted(()=>({transaction:vi.fn(),query:vi.fn(),execute:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:db.transaction,$executeRaw:db.execute}}));
import {McpUsageBlocked,markMcpToolFailure,trackedContaAzulFetch,withContaAzulUsage} from "./usage";
import {caSafeHeaders,caSafeOperation,caUsageDay,caUsageRange,caWindowHeadroom} from "./usage-model";
const connection={id:"connection",clientId:"client",organizationId:"org",externalTenantId:"tenant"};
beforeEach(()=>{vi.resetAllMocks();db.transaction.mockImplementation(work=>work({$queryRaw:db.query,$executeRaw:db.execute}));db.query.mockResolvedValue([]);db.execute.mockResolvedValue(1);});
it("uses Brasília midnight and rejects impossible dates",()=>{expect(caUsageDay(new Date("2026-12-30T02:59:00Z"))).toBe("2026-12-29");expect(caUsageRange("2026-12-29")).toEqual({start:new Date("2026-12-29T03:00:00Z"),end:new Date("2026-12-30T03:00:00Z")});expect(()=>caUsageRange("2026-02-30")).toThrow();expect(()=>caUsageRange("no-date")).toThrow();});
it("redacts query parameters and entity IDs and permits only rate headers",()=>{expect(caSafeOperation("API","/v1/pessoas/12345?access_token=SECRET")).toBe("/v1/pessoas/:id");expect(caSafeOperation("MCP","tools/call:obterEmpresaDaContaConectada")).toBe("tools/call:obterEmpresaDaContaConectada");expect(caSafeOperation("MCP","token SECRET")).toBe("mcp/request");expect(caSafeHeaders(new Headers({Authorization:"SECRET","Set-Cookie":"SECRET","Retry-After":"60","X-RateLimit-Remaining":"5"}))).toEqual({"retry-after":"60","x-ratelimit-remaining":"5"});expect(caWindowHeadroom(12,605)).toEqual({perSecond:0,perMinute:0});});
it("does not send MCP when paused or the internal daily limit has been reserved",async()=>{
 const send=vi.fn();db.query.mockResolvedValueOnce([{enabled:false,dailyLimit:null}]);await expect(trackedContaAzulFetch(connection,"MCP","initialize",send)).rejects.toMatchObject({code:"MCP_PAUSED"});
 db.query.mockResolvedValueOnce([{enabled:true,dailyLimit:5}]).mockResolvedValueOnce([{used:5}]);await expect(trackedContaAzulFetch(connection,"MCP","initialize",send)).rejects.toMatchObject({code:"MCP_DAILY_LIMIT"});expect(send).not.toHaveBeenCalled();
});
it("reserves before sending, records each attempt and leaves the body readable",async()=>{
 const send=vi.fn(async()=>{expect(db.execute.mock.calls.some(c=>c[0].join("").includes("INSERT INTO"))).toBe(true);return Response.json({value:42});});
 const response=await withContaAzulUsage("CONNECTION_CHECK",()=>trackedContaAzulFetch(connection,"MCP","tools/call:obterEmpresaDaContaConectada",send));expect(await response.json()).toEqual({value:42});expect(db.execute.mock.calls.some(c=>c.includes("CONNECTION_CHECK"))).toBe(true);await markMcpToolFailure(response);expect(db.execute.mock.calls.at(-1)?.[0].join("")).toContain("TOOL_ERROR");
});
it("logs rate limits and network failures without storing request or response content",async()=>{
 await trackedContaAzulFetch(connection,"MCP","initialize",async()=>new Response("private data",{status:429,headers:{"retry-after":"30"}}));expect(db.execute.mock.calls.at(-1)).toContain("HTTP_ERROR");expect(db.execute.mock.calls.at(-1)).toContain('{"retry-after":"30"}');expect(JSON.stringify(db.execute.mock.calls)).not.toContain("private data");
 await expect(trackedContaAzulFetch(connection,"MCP","initialize",async()=>{throw Error("network failure");})).rejects.toThrow("network failure");expect(db.execute.mock.calls.at(-1)?.[0].join("")).toContain("NETWORK_ERROR");
});
it("fails closed for MCP if control is unavailable, while preserving existing API availability",async()=>{
 db.transaction.mockRejectedValue(Error("storage offline"));const send=vi.fn(async()=>new Response("ok"));await expect(trackedContaAzulFetch(connection,"MCP","initialize",send)).rejects.toBeInstanceOf(McpUsageBlocked);expect(send).not.toHaveBeenCalled();const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});await expect(trackedContaAzulFetch(connection,"API","/v1/financeiro/contas",send)).resolves.toBeInstanceOf(Response);expect(send).toHaveBeenCalledTimes(1);warn.mockRestore();
});
it("uses one shared lock key per organization/client for budget reservations",async()=>{
 await trackedContaAzulFetch(connection,"MCP","initialize",async()=>new Response("ok"));expect(db.execute.mock.calls[0][0].join("")).toContain("pg_advisory_xact_lock");expect(db.execute.mock.calls[0]).toContain("ca-mcp-budget:org:client");
});
