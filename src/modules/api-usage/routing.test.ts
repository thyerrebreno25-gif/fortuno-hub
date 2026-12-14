import {describe,it,expect} from "vitest";
import {chooseAIRoute,complimentaryDayRange,DEFAULT_AI_POLICY,estimatedTokenUSD} from "./model";
const policy={...DEFAULT_AI_POLICY,complimentaryEnabled:true};
describe("cotas separadas e custos",()=>{
 it("prioriza cota maior, depois menor, depois crédito",()=>{
  expect(chooseAIRoute(policy,{LARGE:0,SMALL:0,paidUSD:0},4000,500)).toMatchObject({model:"gpt-5.4-mini",group:"LARGE",reservedUSD:0});
  expect(chooseAIRoute(policy,{LARGE:2249999,SMALL:0,paidUSD:0},4000,500)).toMatchObject({model:"gpt-6-luna",group:"SMALL"});
  expect(chooseAIRoute(policy,{LARGE:2250000,SMALL:225000,paidUSD:0},4000,500)).toMatchObject({model:"gpt-6-luna",group:null,billingRoute:"PAID",reservedUSD:.00065});
 });
 it("inclui a chamada inteira na reserva e respeita pausa paga",()=>{
  expect(()=>chooseAIRoute({...policy,paidFallbackEnabled:false},{LARGE:2250000,SMALL:224000,paidUSD:0},4000,500)).toThrow("uso pago");
  expect(()=>chooseAIRoute(policy,{LARGE:2250000,SMALL:225000,paidUSD:.25},1,1)).toThrow("teto");
 });
 it("zera a cota às 00h UTC, 21h em Brasília",()=>{
  expect(complimentaryDayRange(new Date("2026-12-15T00:01:00Z")).start.toISOString()).toBe("2026-12-15T00:00:00.000Z");
 });
 it("300 requisições de 2000/500 tokens equivalem a US$0,135 no fallback",()=>{
  expect(estimatedTokenUSD("gpt-6-luna",300*2000,300*500,0)).toBeCloseTo(.135);
  expect(300*(2000+500)).toBe(750000);
 });
});
