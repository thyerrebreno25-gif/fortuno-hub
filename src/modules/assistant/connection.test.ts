import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({policy:vi.fn(),fetch:vi.fn()}));
vi.mock("@/modules/api-usage/server",()=>({aiProviderPolicy:mocks.policy,openAIFetch:mocks.fetch}));
import {checkAssistantOpenAI} from "./connection";
const scope={organizationId:"org",userId:"user",feature:"CONNECTION_CHECK" as const};
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("OPENAI_API_KEY","test-only");mocks.policy.mockResolvedValue({model:"gpt-6-luna"});});
afterEach(()=>vi.unstubAllEnvs());
describe("diagnóstico OpenAI sem geração",()=>{
 it("consulta o modelo central e não presume crédito disponível",async()=>{
  mocks.fetch.mockResolvedValue(Response.json({id:"gpt-6-luna"}));
  expect(await checkAssistantOpenAI(scope)).toMatchObject({model:"gpt-6-luna",modelAvailable:true,billingVerified:false});
  expect(mocks.fetch.mock.calls[0][1]).toBe("models/gpt-6-luna");
  expect(mocks.fetch.mock.calls[0][2].body).toBeUndefined();
 });
 it("não confirma modelo diferente e não tenta geração como alternativa",async()=>{
  mocks.fetch.mockResolvedValue(Response.json({id:"other"}));
  await expect(checkAssistantOpenAI(scope)).rejects.toThrow("não confirmou");
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
 });
 it("falha sem chave antes de chamar a API",async()=>{
  vi.stubEnv("OPENAI_API_KEY","");
  await expect(checkAssistantOpenAI(scope)).rejects.toThrow("chave");
  expect(mocks.fetch).not.toHaveBeenCalled();
 });
});
