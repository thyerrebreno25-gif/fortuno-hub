import {describe,it,expect} from "vitest";
import {assistantExecution} from "./execution";
import {hubFollowUp} from "./conversation";
import {planAssistantRequest} from "./request-plan";
describe("modos e contexto da assistente",()=>{
 it("somente IA interpreta inclusive perguntas reconhecidas, sem interceptação por regras",()=>{
  expect(assistantExecution("AI","Oi, tudo bem?",[])).toBe("AI");
  expect(assistantExecution("AI","Quantidade de tarefas abertas hoje",[])).toBe("AI");
 });
 it("mesclado economiza nas consultas simples e deixa análises para IA",()=>{
  expect(assistantExecution("AUTO","Quantidade de tarefas abertas hoje",[])).toBe("INTERNAL");
  expect(assistantExecution("AUTO","Analise a distribuição das tarefas da equipe e compare os gargalos",[])).toBe("AI");
  expect(assistantExecution("INTERNAL","Analise todos os gargalos",[])).toBe("INTERNAL");
 });
 it("deixa a IA escolher a consulta do Notion sem forçar respostas da base",()=>{
  expect(assistantExecution("AI","Busque no Notion a conta do Bradesco do cliente Jadlog",[])).toBe("AI");
  expect(assistantExecution("AUTO","Busque no Notion a conta do Bradesco do cliente Jadlog",[])).toBe("INTERNAL");
 });
 it("não confunde diárias com ações de Daily",()=>{
  expect(planAssistantRequest("Quais atividades diárias estão abertas hoje?")).toMatchObject({kind:"HUB",area:"tasks"});
  expect(planAssistantRequest("Quais atividades Daily estão abertas hoje?")).toMatchObject({kind:"HUB",area:"daily"});
 });
 const history=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{area:"tasks",client_id:"",query:"Quantidade de tarefas abertas hoje",period_start:"2026-12-14",period_end:"2026-12-14"}}]}}];
 it("mantém recorte nas continuações e permite alteração explícita do período",()=>{
  expect(hubFollowUp("Quais essas tarefas?",history)).toMatchObject({area:"tasks",query:"Quantidade de tarefas abertas hoje — Quais essas tarefas?",period:{start:"2026-12-14",end:"2026-12-14"}});
  expect(hubFollowUp("Quais essas tarefas de ontem?",history)).toBeNull();
  expect(hubFollowUp("Quais essas tarefas?",[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",arguments:{area:"tasks",client_id:"outro"}}]}}],"cliente")).toBeNull();
 });
});

it("mesclado usa IA para interação e contexto em vez de devolver sempre frases prontas",()=>{
 expect(assistantExecution("AUTO","Oi, tudo bem?",[])).toBe("AI");
 expect(assistantExecution("AUTO","Como podemos organizar melhor o trabalho?",[])).toBe("AI");
 expect(assistantExecution("AUTO","E a Eduarda?",[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{area:"tasks"}}]}}])).toBe("AI");
 expect(assistantExecution("INTERNAL","Oi, tudo bem?",[])).toBe("INTERNAL");
});
