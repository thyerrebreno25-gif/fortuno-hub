import {describe,it,expect} from "vitest";
import {resolveClientMention,resolveClientClarification,pendingClientClarification} from "./client-resolution";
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

describe("nomes fantasia sem confusão com a palavra conta",()=>{
 const aliases=[{id:"conta",name:"CONTA DISTRIBUIDORA DE MEDICAMENTOS LTDA"},{id:"jad",name:"PL SERVICOS - 22",serviceAliases:"Jadlog\nPL Serviços de Entrega Rapida LTDA"},{id:"d",name:"FIGUEIREDO E SALVIO ODONTOLOGIA E ESTETICA LTDA",serviceAliases:"D'Linea Odontologia"}];
 it.each(["qual o acesso da conta do Bradesco da jadlog? busque no notion","Dados bancários da conta Bradesco do cliente Jadlog","E da Jadlog?"])("resolve a empresa certa em %s",prompt=>{
  expect(resolveClientMention(prompt,aliases,aliases[0])).toMatchObject({kind:"resolved",client:{id:"jad"}});
 });
 it("reconhece nome fantasia escrito com pontuação diferente",()=>expect(resolveClientMention("d.linea é qual cliente?",aliases)).toMatchObject({kind:"resolved",client:{id:"d"}}));
 it("não escolhe CONTA quando o nome pedido não existe",()=>expect(resolveClientMention("qual o acesso da conta do Bradesco da jaddlog? busque no notion",aliases,aliases[0])).toMatchObject({kind:"none",explicit:true}));
 it("pede unidade quando o nome fantasia é compartilhado",()=>expect(resolveClientMention("Jadlog",aliases.concat({id:"jad2",name:"PL SERVICOS - 03",serviceAliases:"Jadlog"}))).toMatchObject({kind:"ambiguous"}));
 it("continua o mesmo cliente para uma pergunta sobre outro banco",()=>expect(resolveClientMention("E o acesso do Itaú?",aliases,aliases[1])).toMatchObject({kind:"resolved",client:{id:"jad"}}));
 it("não troca conversa genérica por consulta de suporte",()=>expect(planAssistantRequest("Teste técnico: organize em três passos uma rotina genérica para conferir documentos antes de iniciar uma atividade.").kind).not.toBe("HUB"));
});

describe("continuação depois de escolher a unidade",()=>{
 it.each(["22","a 22","é a 22","unidade 22","PL SERVICOS - 22"])("aceita %s sem obrigar a repetir a pergunta",prompt=>{
  expect(resolveClientClarification(prompt,clients.filter(c=>c.id.startsWith("p")))).toMatchObject({kind:"resolved",client:{id:"p1"}});
 });
 it("não transforma uma pergunta nova em resposta de confirmação",()=>{
  expect(resolveClientClarification("Qual o saldo da LAZU?",clients)).toBeNull();
  expect(resolveClientClarification("03",clients.filter(c=>c.id==="p1"))).toBeNull();
 });
 it("retoma somente a última confirmação pendente",()=>{
  const pending={role:"ASSISTANT",metadata:{clientClarification:{prompt:"qual o acesso Bradesco da Jadlog no Notion?",candidateIds:["p1","p2"]}}};
  expect(pendingClientClarification([pending])?.prompt).toContain("Bradesco");
  expect(pendingClientClarification([pending,{role:"ASSISTANT",metadata:{}}])).toBeNull();
 });
});

describe("pessoas e expressões de trabalho não são nomes de clientes",()=>{
 it.each(["Quantas tarefas da Eduarda existem para hoje?","Quantas atividades a Eduarda tem hoje?","Tarefas da minha equipe","Atividades de hoje","Tarefas do mês"])( "não bloqueia %s com pedido de CNPJ",prompt=>{
  expect(resolveClientMention(prompt,clients,clients[0])).toMatchObject({kind:"none",explicit:false});
 });
 it("continuação por pessoa não exige cliente, mas empresa mencionada continua identificada",()=>{
  expect(resolveClientMention("E da Eduarda?",clients,clients[0],{operationalContext:true})).toMatchObject({kind:"none",explicit:false});
  expect(resolveClientMention("E da LAZU?",clients,clients[0],{operationalContext:true})).toMatchObject({kind:"resolved",client:{id:"l"}});
  expect(resolveClientMention("Tarefas do cliente Inexistente",clients,clients[0],{operationalContext:true})).toMatchObject({kind:"none",explicit:true});
 });
});

it("tarefas desse cliente mantém a empresa já confirmada",()=>{
 expect(resolveClientMention("Quais tarefas desse cliente estão abertas hoje?",clients,clients[0])).toMatchObject({kind:"resolved",client:{id:"h"}});
});
