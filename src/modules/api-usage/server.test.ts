vi.mock("@/modules/api-usage/provider-config",()=>({textAIKey:async()=>process.env.OPENAI_API_KEY?.trim(),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],checkedAt:null,dailyLimitUSD:.25,dailyUsedUSD:0,revision:0,workspaceId:null})}));
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({query:vi.fn(),execute:vi.fn(),txquery:vi.fn(),txexecute:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$queryRaw:m.query,$executeRaw:m.execute,$transaction:m.transaction}}));
import {aiProviderPolicy,openAIFetch} from "./server";
import {aiDayRange,estimatedTokenUSD,openAIUsage,safeRateLimits} from "./model";
const scope={organizationId:"org1",userId:"u1",feature:"ASSISTANT" as const};
const policy={provider:"OPENAI",enabled:true,model:"gpt-6-luna",dailyRequestLimit:50,fallbackToInternal:true,automaticSwitch:false,revision:1,complimentaryEnabled:true,complimentaryModel:"gpt-5.6-terra"};
beforeEach(()=>{vi.resetAllMocks();m.query.mockResolvedValue([policy]);m.txquery.mockResolvedValue([]).mockResolvedValueOnce([policy]).mockResolvedValueOnce([{count:0}]);m.execute.mockResolvedValue(1);m.txexecute.mockResolvedValue(1);m.transaction.mockImplementation(fn=>fn({$queryRaw:m.txquery,$executeRaw:m.txexecute}));});
afterEach(()=>vi.unstubAllGlobals());
describe("medição e controle de APIs",()=>{
 it("registra consumo real e cotas, sem guardar prompt, chave ou resposta",async()=>{
  const remote=vi.fn().mockResolvedValue(Response.json({model:"gpt-6-luna",output_text:"CONTEUDO_PRIVADO",usage:{input_tokens:100,output_tokens:20,input_tokens_details:{cached_tokens:30}}},{headers:{"x-request-id":"req1","x-ratelimit-remaining-requests":"9"}}));
  vi.stubGlobal("fetch",remote);
  const result=await openAIFetch(scope,"responses",{method:"POST",headers:{Authorization:"Bearer CHAVE_PRIVADA"},body:JSON.stringify({model:"gpt-6-luna",input:"PERGUNTA_PRIVADA"})});
  expect((await result.json()).output_text).toBe("CONTEUDO_PRIVADO");
  const stored=JSON.stringify([m.txexecute.mock.calls,m.execute.mock.calls]);
  expect(stored).not.toMatch(/PERGUNTA_PRIVADA|CHAVE_PRIVADA|CONTEUDO_PRIVADO/);
  expect(stored).toContain("req1");expect(stored).toContain("SUCCESS");
  expect(stored).toContain("x-ratelimit-remaining-requests");
  expect(remote).toHaveBeenCalledTimes(1);
 });
 it("desativação bloqueia novas chamadas antes da rede",async()=>{
  m.txquery.mockReset().mockResolvedValue([{...policy,enabled:false}]);const remote=vi.fn();vi.stubGlobal("fetch",remote);
  await expect(openAIFetch(scope,"responses",{body:JSON.stringify({input:"texto"})})).rejects.toThrow("desativada");expect(remote).not.toHaveBeenCalled();expect(m.txexecute).toHaveBeenCalledTimes(2);
 });
 it("limite é reservado sob trava e não tenta outro provedor pago",async()=>{
  m.txquery.mockReset().mockResolvedValueOnce([{...policy,dailyRequestLimit:1}]).mockResolvedValueOnce([{count:1}]);const remote=vi.fn();vi.stubGlobal("fetch",remote);
  await expect(openAIFetch(scope,"responses",{body:JSON.stringify({input:"texto"})})).rejects.toThrow("limite diário");expect(remote).not.toHaveBeenCalled();expect(m.execute).not.toHaveBeenCalled();
 });
 it("falha de rede não é repetida e não aparece como consumo confirmado de tokens",async()=>{
  const remote=vi.fn().mockRejectedValue(new Error("network"));vi.stubGlobal("fetch",remote);
  await expect(openAIFetch(scope,"responses",{body:JSON.stringify({input:"texto"})})).rejects.toThrow("network");
  expect(remote).toHaveBeenCalledTimes(1);expect(JSON.stringify(m.execute.mock.calls)).toContain("NETWORK_ERROR");
 });
 it("diagnóstico de modelo pode funcionar com provedor pausado sem gerar texto",async()=>{
  m.txquery.mockReset().mockResolvedValue([{...policy,enabled:false}]);const remote=vi.fn().mockResolvedValue(Response.json({id:"gpt-6-luna"}));vi.stubGlobal("fetch",remote);
  await openAIFetch({...scope,feature:"CONNECTION_CHECK"},"models/gpt-6-luna",{method:"GET"});
  expect(remote.mock.calls[0][0]).toBe("https://api.openai.com/v1/models/gpt-6-luna");expect(m.txquery).toHaveBeenCalledTimes(1);
 });
 it("não aceita endpoints arbitrários nem organização ausente",async()=>{
  const remote=vi.fn();vi.stubGlobal("fetch",remote);
  await expect(openAIFetch(scope,"../../anything",{})).rejects.toThrow("Endpoint");
  await expect(openAIFetch({...scope,organizationId:""},"responses",{})).rejects.toThrow("organização");expect(remote).not.toHaveBeenCalled();
 });
 it("não presume saldo financeiro ou uso de tokens ausente",()=>{
  expect(openAIUsage({})).toMatchObject({inputTokens:null,outputTokens:null,cachedInputTokens:null});
  expect(safeRateLimits(new Headers({Authorization:"secret","set-cookie":"secret","x-ratelimit-limit-tokens":"60000"}))).toEqual({"x-ratelimit-limit-tokens":"60000"});
  expect(estimatedTokenUSD("gpt-6-luna",1000000,1000000,0)).toBeCloseTo(.95);
  expect(estimatedTokenUSD("other",1,1,0)).toBeNull();
  expect(()=>aiDayRange("2026-02-31")).toThrow();
 });
 it("usa a política da organização e o modelo solicitado",async()=>expect(await aiProviderPolicy("org1")).toMatchObject({model:"gpt-6-luna",enabled:true}));
});

describe("roteamento da oferta e orçamento",()=>{
 it("usa a cota maior antes dos créditos e registra o modelo efetivo",async()=>{
  m.txquery.mockReset().mockResolvedValue([]).mockResolvedValueOnce([{...policy,complimentaryEnabled:true,complimentaryModel:"gpt-5.6-terra"}]).mockResolvedValueOnce([{count:0}]).mockResolvedValueOnce([{large:0,small:0,paid:"0"}]);
  const remote=vi.fn().mockResolvedValue(Response.json({id:"resp_test",model:"gpt-5.6-terra",usage:{input_tokens:10,output_tokens:5}}));vi.stubGlobal("fetch",remote);
  await openAIFetch(scope,"responses",{body:JSON.stringify({model:"gpt-6-luna",input:"Explique em uma frase o que é uma lista.",max_output_tokens:100})});
  expect(JSON.parse(remote.mock.calls[0][1].body)).toMatchObject({model:"gpt-5.6-terra",service_tier:"default"});
  expect(JSON.stringify(m.txexecute.mock.calls)).toContain("COMPLIMENTARY_ESTIMATE");
  expect(JSON.stringify(m.execute.mock.calls)).toContain("resp_test");
 });
 it("bloqueia antes da rede quando a franquias estão cheias e o uso pago está bloqueado",async()=>{
  m.txquery.mockReset().mockResolvedValue([]).mockResolvedValueOnce([{...policy,complimentaryEnabled:true}]).mockResolvedValueOnce([{count:0}]).mockResolvedValueOnce([{large:2500000,small:250000,paid:".2499"}]);
  const remote=vi.fn();vi.stubGlobal("fetch",remote);
  await expect(openAIFetch(scope,"responses",{body:JSON.stringify({model:"gpt-6-luna",input:"texto",max_output_tokens:1500})})).rejects.toThrow("uso pago");
  expect(remote).not.toHaveBeenCalled();
 });
 it("não reaproveita cadeia sem reserva de contexto e não envia credenciais compartilhadas",async()=>{
  m.txquery.mockReset().mockResolvedValue([]).mockResolvedValueOnce([{...policy,complimentaryEnabled:true}]).mockResolvedValueOnce([{count:0}]);
  const remote=vi.fn();vi.stubGlobal("fetch",remote);
  await expect(openAIFetch(scope,"responses",{body:JSON.stringify({model:"gpt-6-luna",input:"senha: segredo",max_output_tokens:100})})).rejects.toThrow("credenciais");
  expect(remote).not.toHaveBeenCalled();
 });
});

it("serializes reservations against the shared credential and includes output capacity",async()=>{m.txquery.mockReset().mockResolvedValue([]).mockResolvedValueOnce([policy]).mockResolvedValueOnce([{count:0}]).mockResolvedValueOnce([{large:"2495000",small:"250000",paid:"0",total:"2745000"}]);const remote=vi.fn();vi.stubGlobal("fetch",remote);await expect(openAIFetch(scope,"responses",{body:JSON.stringify({input:"x".repeat(6000),max_output_tokens:1000})})).rejects.toThrow("uso pago");expect(remote).not.toHaveBeenCalled();expect(JSON.stringify(m.txexecute.mock.calls)).toContain("ai-provider:OPENAI");});
it("rejects unmetered bodies and separately billed audio/tools before network access",async()=>{const remote=vi.fn();vi.stubGlobal("fetch",remote);await expect(openAIFetch(scope,"responses",{})).rejects.toThrow("JSON válido");await expect(openAIFetch(scope,"audio/transcriptions",{body:new FormData()})).rejects.toThrow("cobrança separada");await expect(openAIFetch(scope,"responses",{body:JSON.stringify({input:"texto",tools:[{type:"web_search"}]})})).rejects.toThrow("cobrança separada");expect(remote).not.toHaveBeenCalled();});

it("blocks paused features before reserving quota or contacting OpenAI",async()=>{m.txquery.mockReset().mockResolvedValue([{...policy,disabledFeatures:["ASSISTANT"]}]);const remote=vi.fn();vi.stubGlobal("fetch",remote);await expect(openAIFetch(scope,"responses",{body:JSON.stringify({input:"texto"})})).rejects.toThrow("funcionalidade está pausada");expect(remote).not.toHaveBeenCalled();expect(m.execute).not.toHaveBeenCalled();expect(m.txexecute).toHaveBeenCalledTimes(2);});
it("respects the stored paid-release policy instead of silently overriding it",async()=>{m.query.mockResolvedValue([{...policy,paidFallbackEnabled:true,dailyPaidTextLimitUSD:.25,disabledFeatures:["EMAIL_WRITING"]}]);expect(await aiProviderPolicy("org1")).toMatchObject({paidFallbackEnabled:true,dailyPaidTextLimitUSD:.25,disabledFeatures:["EMAIL_WRITING"]});});
it("records the paid route only after a scoped release and complete budget reservation",async()=>{m.txquery.mockReset().mockResolvedValue([]).mockResolvedValueOnce([{...policy,paidFallbackEnabled:true,dailyPaidTextLimitUSD:.25}]).mockResolvedValueOnce([{count:0}]).mockResolvedValueOnce([{large:2500000,small:250000,paid:"0",total:2750000}]);const remote=vi.fn().mockResolvedValue(Response.json({model:"gpt-6-luna",usage:{input_tokens:100,output_tokens:20}}));vi.stubGlobal("fetch",remote);await openAIFetch(scope,"responses",{body:JSON.stringify({input:"texto",max_output_tokens:100})});expect(remote).toHaveBeenCalledOnce();expect(JSON.stringify(m.txexecute.mock.calls)).toContain('PAID');});
