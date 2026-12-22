vi.mock("@/modules/api-usage/provider-config",()=>({textAIKey:async()=>process.env.OPENAI_API_KEY?.trim(),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],checkedAt:null,dailyLimitUSD:.25,dailyUsedUSD:0,revision:0,workspaceId:null})}));
import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({policy:vi.fn(),fetch:vi.fn(),execute:vi.fn(),query:vi.fn()}));
vi.mock("@/modules/api-usage/server",()=>({aiProviderPolicy:mocks.policy,openAIFetch:mocks.fetch}));
vi.mock("@/lib/prisma",()=>({prisma:{$executeRaw:mocks.execute,$queryRaw:mocks.query}}));
import {checkAssistantOpenAI} from "./connection";
const scope={organizationId:"org",userId:"user",feature:"CONNECTION_CHECK" as const};
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("OPENAI_API_KEY","test-only");mocks.policy.mockResolvedValue({model:"gpt-6-luna"});mocks.query.mockResolvedValue([]);mocks.execute.mockResolvedValue(1);});
afterEach(()=>vi.unstubAllEnvs());
describe("catálogo OpenAI sem geração",()=>{
 it("consulta modelos da chave e escolhe o mais capaz da cota maior",async()=>{
  mocks.fetch.mockResolvedValue(Response.json({data:[{id:"gpt-6-luna"},{id:"gpt-5.4-mini"},{id:"gpt-5.6-terra"},{id:"gpt-4.1-mini"}]}));
  expect(await checkAssistantOpenAI(scope)).toMatchObject({model:"gpt-6-luna",modelAvailable:true,billingVerified:false,complimentaryModel:"gpt-5.6-terra"});
  expect(mocks.fetch.mock.calls[0][1]).toBe("models");expect(mocks.fetch.mock.calls[0][2].body).toBeUndefined();
  expect(JSON.stringify(mocks.execute.mock.calls)).toContain("gpt-5.6-terra");
 });
 it("exclui modelos já rejeitados e não escolhe 4.1 por conveniência",async()=>{
  mocks.fetch.mockResolvedValue(Response.json({data:[{id:"gpt-6-luna"},{id:"gpt-5.4-mini"},{id:"gpt-4.1-mini"}]}));mocks.query.mockResolvedValue([{model:"gpt-5.4-mini"}]);
  expect(await checkAssistantOpenAI(scope)).toMatchObject({complimentaryModel:"",model:"gpt-6-luna"});
 });
 it("não confirma catálogo malformado nem tenta gerar texto",async()=>{
  mocks.fetch.mockResolvedValue(Response.json({id:"other"}));
  await expect(checkAssistantOpenAI(scope)).rejects.toThrow("não confirmou");
  expect(mocks.fetch).toHaveBeenCalledTimes(1);expect(mocks.execute).not.toHaveBeenCalled();
 });
 it("falha sem chave antes de chamar a API",async()=>{
  vi.stubEnv("OPENAI_API_KEY","");await expect(checkAssistantOpenAI(scope)).rejects.toThrow("chave");expect(mocks.fetch).not.toHaveBeenCalled();
 });
});
