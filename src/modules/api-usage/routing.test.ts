import {describe,it,expect} from "vitest";
import {chooseAIRoute,complimentaryDayRange,DEFAULT_AI_POLICY,estimatedTokenUSD,selectComplimentaryModel} from "./model";
const policy={...DEFAULT_AI_POLICY,complimentaryEnabled:true,complimentaryModel:"gpt-5.6-terra"};
describe("free quotas and explicit paid release",()=>{
 it("uses the entire eligible pool without a 2.2m Hub ceiling",()=>{
  expect(chooseAIRoute(policy,{LARGE:2400000,SMALL:0,paidUSD:0,totalTokens:2400000},4000,500)).toMatchObject({group:"LARGE",reservedUSD:0});
  expect(chooseAIRoute(policy,{LARGE:2500000,SMALL:0,paidUSD:0},4000,500)).toMatchObject({group:"SMALL"});
  expect(()=>chooseAIRoute(policy,{LARGE:2500000,SMALL:250000,paidUSD:0},1,1)).toThrow("uso pago");
 });
 it("uses credits only after explicit release and reserves the whole estimated charge",()=>{
  const paid={...policy,paidFallbackEnabled:true,dailyPaidTextLimitUSD:.25},used={LARGE:2500000,SMALL:250000,paidUSD:0};
  const route=chooseAIRoute(paid,used,2000,500);expect(route).toMatchObject({billingRoute:"PAID",model:"gpt-6-luna",group:null,reservedTokens:2500});expect(route.reservedUSD).toBeCloseTo(.00045);
  expect(()=>chooseAIRoute(paid,{...used,paidUSD:.2499},2000,500)).toThrow("teto diário");
  expect(()=>chooseAIRoute({...paid,dailyPaidTextLimitUSD:0},used,1,1)).toThrow("teto diário");
  expect(chooseAIRoute(paid,{...used,LARGE:0},2000,500).billingRoute).toBe("COMPLIMENTARY_ESTIMATE");
 });
 it("accounts for current long-context pricing when reserving paid Luna calls",()=>{expect(estimatedTokenUSD("gpt-6-luna",300000,1000,0)).toBeCloseTo(.06075);});
 it("resets the offer at 00h UTC",()=>{expect(complimentaryDayRange(new Date("2026-12-15T00:01:00Z")).start.toISOString()).toBe("2026-12-15T00:00:00.000Z");});
});

describe("catálogo elegível por capacidade",()=>{
 it("prefere Terra a mini e não usa modelo fora do catálogo",()=>{
  expect(selectComplimentaryModel(["gpt-4.1-mini","gpt-5.4-mini","gpt-5.6-terra"])).toBe("gpt-5.6-terra");
  expect(selectComplimentaryModel(["gpt-4.1-mini","gpt-5.6-luna"])).toBe("");
  expect(selectComplimentaryModel(["gpt-5.4-mini-2026-03-17"])).toBe("gpt-5.4-mini-2026-03-17");
 });
});
