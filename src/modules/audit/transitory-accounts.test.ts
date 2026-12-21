import {describe,it,expect} from "vitest";
import {auditAccountGroup,isTransitoryAccount,transitoryBalanceFindings} from "./transitory-accounts";
describe("saldo de contas transitórias",()=>{
 it("includes cards and Pagar.me, alerts on both signs, and excludes reserves and current accounts",()=>{
  const accounts=[{id:"1",name:"Cartão Itaú",type:"CARTAO_CREDITO",balanceCents:-20000},{id:"2",name:"Pagar.me",type:"OUTROS",balanceCents:15000},{id:"3",name:"Aplicação",type:"APLICACAO",balanceCents:500000},{id:"4",name:"Bradesco",type:"CONTA_CORRENTE",balanceCents:-50000}].map(a=>({...a,date:"2026-12-21",method:"CURRENT"}));
  expect(accounts.map(auditAccountGroup)).toEqual(["CREDIT_CARD","ACQUIRER","RESERVE","CURRENT"]);expect(transitoryBalanceFindings(accounts).map(f=>f.amount)).toEqual([-200,150]);expect(transitoryBalanceFindings(accounts)[0].description).toContain("não um erro confirmado");
 });
 it.each(["Cielo","Getnet","iFood","Meios de recebimento - loja","Stone"])("inclui %s",name=>expect(isTransitoryAccount(name,"")).toBe(true));
 it.each([["Cielo","CONTA_CORRENTE"],["Investimentos XP","INVESTIMENTO"],["Poupança","POUPANCA"],["Caixa da loja","CAIXA"],["Banco Inter","CONTA_CORRENTE"]])("exclui %s %s",(name,type)=>expect(isTransitoryAccount(name,type)).toBe(false));
 it("distingue zero, saldo não zerado e consulta indisponível",()=>{const result=transitoryBalanceFindings([0,12500,null].map((balanceCents,index)=>({id:String(index),name:"Cielo",type:"ADQUIRENTE",date:"2026-10-31",balanceCents,method:balanceCents===null?"UNAVAILABLE":"RECONSTRUCTED"})));expect(result.map(item=>item.ruleCode)).toEqual(["CA_TRANSITORY_NONZERO","CA_TRANSITORY_BALANCE_UNAVAILABLE"]);expect(result[1].amount).toBeNull();});
});
