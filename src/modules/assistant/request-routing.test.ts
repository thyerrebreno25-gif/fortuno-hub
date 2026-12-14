import {describe,it,expect} from "vitest";
import {resolveClientMention} from "./client-resolution";
import {assistantSuggestions,ASSISTANT_AREAS} from "./capabilities";
import {MODULE_CODES} from "@/modules/permissions/catalog";
import {planAssistantRequest} from "./request-plan";
import {assistantFileIntent} from "./file-intent";
const clients=[{id:"h",name:"HB RODRIGUES LTDA",document:"12.345.678/0001-90"},{id:"l",name:"LAZU COMUNICACAO LTDA"},{id:"p1",name:"PL SERVICOS - 22"},{id:"p2",name:"PL SERVICOS - 03"}];
describe("cliente mencionado sem seletor",()=>{
 it.each(["Qual a inadimplência da HB RODRIGUES?","Qual o saldo do cliente HB RODRIGUES?","Cliente 12.345.678/0001-90"])( "resolve %s",prompt=>expect(resolveClientMention(prompt,clients)).toMatchObject({kind:"resolved",client:{id:"h"}}));
 it("distingue unidades de mesmo nome e não usa silenciosamente o contexto antigo",()=>{
  expect(resolveClientMention("Saldo PL SERVICOS 22",clients,clients[0])).toMatchObject({kind:"resolved",client:{id:"p1"}});
  expect(resolveClientMention("Saldo PL SERVICOS",clients,clients[0]).kind).toBe("ambiguous");
  expect(resolveClientMention("Saldo do cliente Inexistente",clients,clients[0])).toMatchObject({kind:"none",explicit:true});
 });
 it("reutiliza contexto só em seguimento sem outra empresa explícita",()=>{
  expect(resolveClientMention("E as categorias?",clients,clients[0])).toMatchObject({kind:"resolved",client:{id:"h"}});
  expect(resolveClientMention("Qual o saldo da LAZU?",clients,clients[0])).toMatchObject({kind:"resolved",client:{id:"l"}});
 });
 it("não inventa correspondência aproximada para nome errado",()=>expect(resolveClientMention("Cliente Rodrrigues",clients).kind).toBe("none"));
});
describe("catálogo e roteamento econômico",()=>{
 it("cobre todas as áreas de permissão e traz três sugestões sem API",()=>{
  expect(new Set(ASSISTANT_AREAS.map(a=>a.module))).toEqual(new Set(MODULE_CODES));
  expect(assistantSuggestions("")).toHaveLength(3);expect(assistantSuggestions("e-mail")).toHaveLength(3);
  expect(assistantSuggestions("impostos")[0]).toContain("guias");
 });
 it.each([
  ["Qual a inadimplência da HB RODRIGUES?","POSITION"],
  ["Qual o saldo da LAZU?","POSITION"],
  ["Quanto há em aberto do cliente HB Rodrigues?","POSITION"],
  ["Quais tarefas estão impedidas?","HUB"],
  ["Quais guias de impostos estão faltando em janeiro de 2027?","HUB"],
  ["O e-mail do cliente já chegou?","HUB"],
  ["Quem é o responsável do cliente?","OVERVIEW"],
  ["Qual é o regime tributário no Notion?","NOTION"],
  ["Como importar uma fatura?","HELP"],
  ["Uma pergunta ainda sem padrão","UNKNOWN"]
 ])("%s → %s",(prompt,kind)=>expect(planAssistantRequest(prompt).kind).toBe(kind));
 it("não usa a pergunta de impostos como conta financeira",()=>expect(planAssistantRequest("Quais impostos a pagar estão faltando?")).toMatchObject({kind:"HUB",area:"obligations"}));
 it("distingue datas no horário de Brasília",()=>expect(planAssistantRequest("Quais tarefas de ontem?",new Date("2026-12-14T01:00:00Z"))).toMatchObject({kind:"HUB",period:{start:"2026-12-12",end:"2026-12-12"}}));
 it("encaminha fatura, XML e planilha a leitores sem IA",()=>{
  expect(assistantFileIntent("Fatura Itau.pdf")).toMatchObject({reader:"INVOICE",bank:"Itaú"});
  expect(assistantFileIntent("documento.xml")).toMatchObject({reader:"PURCHASE"});
  expect(assistantFileIntent("rede.xlsx")).toMatchObject({reader:"ACQUIRER"});
  expect(assistantFileIntent("extrato.pdf")).toMatchObject({reader:"STATEMENT"});
  expect(assistantFileIntent("qualquer.pdf")).toBeNull();
 });
});
