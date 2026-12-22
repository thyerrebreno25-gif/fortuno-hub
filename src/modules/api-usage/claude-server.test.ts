import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({config:vi.fn(),query:vi.fn(),execute:vi.fn(),network:vi.fn()}));
vi.mock("./provider-config",()=>({claudeConfig:m.config,claudeKey:()=>"CLAUDE_TEST_SECRET",claudeHeaders:()=>({Authorization:"Bearer CLAUDE_TEST_SECRET"})}));
vi.mock("@/lib/prisma",()=>{const tx={$queryRaw:m.query,$executeRaw:m.execute};return {prisma:{...tx,$transaction:async(fn:(tx:unknown)=>Promise<unknown>)=>fn(tx)}};});
import {claudeFetch} from "./claude-server";
const scope={organizationId:"org",userId:"u",feature:"AUDIT_BATCH" as const},payload={input:"PRIVATE_FINANCIAL_DATA",max_output_tokens:1000};
beforeEach(()=>{vi.resetAllMocks();vi.stubGlobal("fetch",m.network);m.config.mockResolvedValue({enabled:true,model:"claude-sonnet-5-6",modelAvailability:["claude-sonnet-5-6"],dailyPaidTextLimitUSD:.25});m.query.mockImplementation(async sql=>{const text=sql.join("?");return text.includes("disabledFeatures")?[{enabled:true,disabledFeatures:[],dailyRequestLimit:100}]:text.includes("FROM \"HubAIProvider\"")?[{enabled:true,model:"claude-sonnet-5-6",dailyPaidTextLimitUSD:.25}]:[{requests:0,paid:"0"}];});m.network.mockResolvedValueOnce(Response.json({input_tokens:200})).mockResolvedValueOnce(Response.json({id:"msg",model:"claude-sonnet-5-6",stop_reason:"end_turn",content:[{type:"text",text:"PRIVATE_RESPONSE"}],usage:{input_tokens:200,output_tokens:100}},{headers:{"request-id":"claude-request"}}));});
it("counts input, reserves the paid cap and records only usage while keeping keys off the OpenAI endpoint",async()=>{
 const response=await claudeFetch(scope,"responses",{headers:{Authorization:"Bearer OPENAI_TEST_SECRET"}},payload);expect((await response.json()).output_text).toBe("PRIVATE_RESPONSE");expect(m.network.mock.calls.map(c=>c[0])).toEqual(["https://api.anthropic.com/v1/messages/count_tokens","https://api.anthropic.com/v1/messages"]);expect(m.network.mock.calls[1][1].headers.Authorization).toBe("Bearer CLAUDE_TEST_SECRET");const stored=JSON.stringify(m.execute.mock.calls);expect(stored).toContain("ANTHROPIC");expect(stored).not.toMatch(/PRIVATE_FINANCIAL_DATA|PRIVATE_RESPONSE|CLAUDE_TEST_SECRET|OPENAI_TEST_SECRET/);
});
it("blocks a paused feature before sending even the token-count request",async()=>{
 m.query.mockResolvedValue([{enabled:true,disabledFeatures:["AUDIT_BATCH"]}]);await expect(claudeFetch(scope,"responses",{},payload)).rejects.toThrow("pausada");expect(m.network).not.toHaveBeenCalled();
});
it("does not generate after the paid reservation exceeds the configured cap",async()=>{
 m.query.mockImplementation(async sql=>sql.join("?").includes("disabledFeatures")?[{enabled:true,disabledFeatures:[],dailyRequestLimit:100}]:sql.join("?").includes('FROM "HubAIProvider"')?[{enabled:true,model:"claude-sonnet-5-6",dailyPaidTextLimitUSD:.001}]:[{requests:0,paid:"0"}]);await expect(claudeFetch(scope,"responses",{},payload)).rejects.toThrow("teto diário");expect(m.network).toHaveBeenCalledTimes(1);expect(m.execute.mock.calls.some(c=>c[0].join("?").includes('INSERT INTO "HubAIRequest"'))).toBe(false);
});
