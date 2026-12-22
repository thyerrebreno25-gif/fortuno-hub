import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),query:vi.fn(),execute:vi.fn(),audit:vi.fn(),config:vi.fn(),network:vi.fn(),encrypt:vi.fn()}));
vi.mock("@/modules/api-usage/access",()=>({apiUsageMember:m.member}));
vi.mock("@/modules/purchase-invoices/server/crypto",()=>({encryptIntegrationSecret:m.encrypt}));
vi.mock("@/modules/api-usage/provider-config",()=>({claudeConfig:m.config,claudeKey:()=>null,claudeHeaders:(key:string)=>({Authorization:"Bearer "+key}),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],revision:0})}));
vi.mock("@/lib/prisma",()=>{const tx={$queryRaw:m.query,$executeRaw:m.execute,auditLog:{create:m.audit}};return {prisma:{...tx,$transaction:async(fn:(tx:unknown)=>Promise<unknown>)=>fn(tx)}};});
import {GET,POST} from "./route";
const send=(data:unknown)=>POST(new Request("https://hub.test/api/settings/ai-providers",{method:"POST",body:JSON.stringify(data)}));
beforeEach(()=>{vi.resetAllMocks();vi.stubGlobal("fetch",m.network);m.member.mockResolvedValue({organizationId:"org",userId:"admin"});m.query.mockResolvedValue([]);m.config.mockResolvedValue({enabled:false,model:"claude-sonnet-5-6",modelAvailability:[],encryptedApiKey:null,dailyPaidTextLimitUSD:.25});m.encrypt.mockReturnValue("encrypted-secret");m.network.mockResolvedValue(Response.json({data:[{id:"claude-sonnet-5-6"}],has_more:false}));});
it("requires administration permission before reading configuration or sending a key",async()=>{
 m.member.mockResolvedValue(null);expect((await GET()).status).toBe(403);expect((await send({action:"CONNECT",key:"TEST_KEY_12345",revision:0})).status).toBe(403);expect(m.network).not.toHaveBeenCalled();expect(m.query).not.toHaveBeenCalled();
});
it("validates models and encrypts the key without exposing it in the response or audit history",async()=>{
 const response=await send({action:"CONNECT",key:"TEST_KEY_12345",workspaceId:"workspace",revision:0});expect(response.status).toBe(200);expect(m.network.mock.calls[0][0]).toBe("https://api.anthropic.com/v1/models?limit=1000");expect(m.encrypt).toHaveBeenCalledWith("TEST_KEY_12345");expect(JSON.stringify(m.execute.mock.calls)).toContain("encrypted-secret");expect(JSON.stringify([await response.json(),m.audit.mock.calls])).not.toMatch(/TEST_KEY_12345|encrypted-secret/);
});
it("does not select an unconfigured Claude or save an unconfirmed model",async()=>{
 expect((await send({action:"SELECT",provider:"ANTHROPIC",revision:0})).status).toBe(400);expect((await send({action:"CONFIGURE",enabled:true,model:"unknown",dailyLimitUSD:1,revision:0})).status).toBe(400);expect(m.audit).not.toHaveBeenCalled();
});
it("preserves the previous provider on stale settings or a rejected API key",async()=>{
 m.query.mockResolvedValue([{revision:2}]);expect((await send({action:"CONNECT",key:"TEST_KEY_12345",revision:0})).status).toBe(409);expect(m.audit).not.toHaveBeenCalled();m.network.mockResolvedValue(Response.json({error:{message:"PRIVATE_ERROR"}},{status:401}));const response=await send({action:"CONNECT",key:"TEST_KEY_12345",revision:2});expect(response.status).toBe(400);expect(JSON.stringify(await response.json())).not.toContain("PRIVATE_ERROR");
});
