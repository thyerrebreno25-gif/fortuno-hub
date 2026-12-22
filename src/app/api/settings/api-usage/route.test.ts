vi.mock("@/modules/api-usage/provider-config",()=>({textAIKey:async()=>process.env.OPENAI_API_KEY?.trim(),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],checkedAt:null,dailyLimitUSD:.25,dailyUsedUSD:0,revision:0,workspaceId:null})}));
import {beforeEach,describe,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),query:vi.fn(),execute:vi.fn(),transaction:vi.fn(),policy:vi.fn()}));
vi.mock("@/modules/api-usage/access",()=>({apiUsageMember:m.member}));
vi.mock("@/modules/api-usage/server",()=>({aiProviderPolicy:m.policy}));
vi.mock("@/lib/prisma",()=>({prisma:{$queryRaw:m.query,$executeRaw:m.execute,$transaction:m.transaction}}));
import {GET,PUT} from "./route";
const policy={provider:"OPENAI",enabled:true,model:"gpt-6-luna",dailyRequestLimit:50,fallbackToInternal:true,automaticSwitch:false,revision:1};
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({organizationId:"org",userId:"u"});m.policy.mockResolvedValue(policy);m.query.mockResolvedValue([]);});
describe("configuração e privacidade do painel de APIs",()=>{
 it("bloqueia leitura e escrita sem autorização",async()=>{
  m.member.mockResolvedValue(null);
  expect((await GET(new Request("http://localhost/api/settings/api-usage"))).status).toBe(403);
  expect((await PUT(new Request("http://localhost/api/settings/api-usage",{method:"PUT",body:"{}"}))).status).toBe(403);
  expect(m.query).not.toHaveBeenCalled();expect(m.transaction).not.toHaveBeenCalled();
 });
 it("rejeita modelo não solicitado, provedor não implementado e alternância fictícia",async()=>{
  for(const change of [{model:"other"},{provider:"GEMINI"},{automaticSwitch:true},{dailyRequestLimit:0},{paidFallbackEnabled:true,dailyPaidTextLimitUSD:0},{dailyPaidTextLimitUSD:-1},{disabledFeatures:["UNKNOWN"]}]){
   const result=await PUT(new Request("http://localhost/api/settings/api-usage",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...policy,...change})}));expect(result.status).toBe(400);
  }
  expect(m.transaction).not.toHaveBeenCalled();
 });
 it("relata ausência de consumo sem fabricar crédito grátis ou limite da API",async()=>{
  const response=await GET(new Request("http://localhost/api/settings/api-usage?day=2026-12-14"));const body=await response.json();
  expect(body.availableInternalRequests).toBe(50);expect(body.latestLimits).toBeNull();
  expect(body.notice).toContain("saldo financeiro não é inferido");
  expect(body.providers.filter((p:{implemented:boolean})=>p.implemented)).toHaveLength(2);
  expect(body.groups).toEqual([]);expect(body.history).toEqual([]);
  const query=JSON.stringify(m.query.mock.calls);expect(query).not.toMatch(/encryptedAccessToken|encryptedRefreshToken|textBody|htmlBody/);expect(query).toContain("org");
 });
 it("recusa data e funcionalidade inválidas antes da leitura",async()=>{
  expect((await GET(new Request("http://localhost/api/settings/api-usage?day=bad"))).status).toBe(400);
  expect((await GET(new Request("http://localhost/api/settings/api-usage?feature=SQL"))).status).toBe(400);expect(m.query).not.toHaveBeenCalled();
 });
 it("não sobrescreve uma revisão alterada em outra tela",async()=>{
  m.transaction.mockImplementation(fn=>fn({$executeRaw:m.execute,$queryRaw:vi.fn().mockResolvedValue([{revision:2}]),auditLog:{create:vi.fn()}}));
  const result=await PUT(new Request("http://localhost/api/settings/api-usage",{method:"PUT",body:JSON.stringify(policy)}));expect(result.status).toBe(409);
 });
});

it("persists scoped feature switches and explicit paid authorization with an audit record",async()=>{const log=vi.fn();m.transaction.mockImplementation(fn=>fn({$executeRaw:m.execute,$queryRaw:vi.fn().mockResolvedValue([{revision:1}]),auditLog:{create:log}}));const result=await PUT(new Request("http://localhost/api/settings/api-usage",{method:"PUT",body:JSON.stringify({...policy,paidFallbackEnabled:true,dailyPaidTextLimitUSD:.25,disabledFeatures:["EMAIL_WRITING","WHATSAPP_WRITING"]})}));expect(result.status).toBe(200);expect(log.mock.calls[0][0].data.afterData).toMatchObject({paidFallbackEnabled:true,dailyPaidTextLimitUSD:.25,disabledFeatures:["EMAIL_WRITING","WHATSAPP_WRITING"]});expect(JSON.stringify(m.execute.mock.calls)).toContain('disabledFeatures');});
