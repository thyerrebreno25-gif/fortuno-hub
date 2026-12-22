import {describe,it,expect} from "vitest";
import {chooseAIRoute,complimentaryDayRange,DEFAULT_AI_POLICY,estimatedTokenUSD,selectComplimentaryModel} from "./model";
const policy={...DEFAULT_AI_POLICY,complimentaryEnabled:true,complimentaryModel:"gpt-5.6-terra"};
describe("cotas separadas e custos",()=>{
 it("usa apenas cotas elegíveis e nunca passa para crédito",()=>{
  expect(chooseAIRoute(policy,{LARGE:0,SMALL:0,paidUSD:0},4000,500)).toMatchObject({model:"gpt-5.6-terra",group:"LARGE",reservedUSD:0});
  expect(chooseAIRoute({...policy,complimentaryModel:""},{LARGE:0,SMALL:0,paidUSD:0},4000,500)).toMatchObject({model:"gpt-6-luna",group:"SMALL"});
  expect(()=>chooseAIRoute({...policy,complimentaryModel:"",paidFallbackEnabled:true},{LARGE:0,SMALL:225000,paidUSD:0},4000,500)).toThrow("uso pago");
 });
 it("reserva entrada e saída e aceita somente chamadas inteiras até 2,2 milhões",()=>{
  expect(chooseAIRoute(policy,{LARGE:2195500,SMALL:0,paidUSD:0},4000,500)).toMatchObject({reservedTokens:4500,billingRoute:"COMPLIMENTARY_ESTIMATE"});
  expect(()=>chooseAIRoute(policy,{LARGE:2195501,SMALL:0,paidUSD:0},4000,500)).toThrow("2.200.000");
  expect(()=>chooseAIRoute(policy,{LARGE:2100000,SMALL:100000,paidUSD:0},1,1)).toThrow("2.200.000");
  expect(()=>chooseAIRoute(policy,{LARGE:0,SMALL:0,paidUSD:0,totalTokens:2200000},1,1)).toThrow("2.200.000");
  expect(()=>chooseAIRoute({...policy,complimentaryEnabled:false,paidFallbackEnabled:true},{LARGE:0,SMALL:0,paidUSD:0},1,1)).toThrow("uso pago");
 });
 it("zera a cota às 00h UTC, 21h em Brasília",()=>{
  expect(complimentaryDayRange(new Date("2026-12-15T00:01:00Z")).start.toISOString()).toBe("2026-12-15T00:00:00.000Z");
 });
 it("300 requisições de 2000/500 tokens equivalem a US$0,135 no fallback",()=>{
  expect(estimatedTokenUSD("gpt-6-luna",300*2000,300*500,0)).toBeCloseTo(.135);
  expect(300*(2000+500)).toBe(750000);
 });
});

describe("catálogo elegível por capacidade",()=>{
 it("prefere Terra a mini e não usa modelo fora do catálogo",()=>{
  expect(selectComplimentaryModel(["gpt-4.1-mini","gpt-5.4-mini","gpt-5.6-terra"])).toBe("gpt-5.6-terra");
  expect(selectComplimentaryModel(["gpt-4.1-mini","gpt-5.6-luna"])).toBe("");
  expect(selectComplimentaryModel(["gpt-5.4-mini-2026-03-17"])).toBe("gpt-5.4-mini-2026-03-17");
 });
});
