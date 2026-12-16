import {describe,it,expect} from "vitest";
import {formatHubResult} from "./query-format";
import type {queryHub} from "./hub-queries";
type Result=Awaited<ReturnType<typeof queryHub>>;
const fixture={area:"tasks",title:"Gestão de tarefas",period:{start:"2026-12-14",end:"2026-12-14"},total:185,summary:[{status:"OPEN",_count:184},{status:"BLOCKED",_count:1}],items:[{id:"private-id",title:"Conciliação",status:"OPEN",client:{name:"Cliente exemplo"},responsible:{name:"Ana"},dueAt:new Date("2026-12-14T15:00Z"),timeEntries:[{seconds:94,startedAt:"antigo"}]}],notice:"Consulta limitada ao período."} as Result;
describe("respostas operacionais resumidas",()=>{
 it("mostra totais sem despejar registros na pergunta de quantidade",()=>{
  const text=formatHubResult(fixture,"Quantidade de tarefas abertas hoje");
  expect(text).toContain("185 atividade");expect(text).toContain("184 aberta");
  expect(text).not.toContain("Conciliação");expect(text).not.toMatch(/_count|OPEN|timeEntries|private-id/);
 });
 it("lista somente campos úteis, com limite explícito, após a continuação",()=>{
  const text=formatHubResult(fixture,"Quantidade de tarefas abertas hoje — Quais essas tarefas?");
  expect(text).toContain("Conciliação");expect(text).toContain("Ana");expect(text).toContain("14/12/2026");
  expect(text).toContain("Mostrando 1 de 185");expect(text).not.toMatch(/_count|OPEN|timeEntries|private-id|94/);
 });
 it("usa concluída/aberta para as ações de Daily sem status técnico",()=>{
  const text=formatHubResult({...fixture,area:"daily",summary:undefined,items:[{title:"Ação da reunião",completedAt:new Date(),dueAt:null}],total:1} as Result,"Quais atividades Daily?");
  expect(text).toContain("Concluída");expect(text).toContain("Sem prazo");expect(text).not.toContain("undefined");
 });
});

it("contagem identifica a pessoa e usa frase direta, sem plural técnico",()=>{
 const text=formatHubResult({...fixture,filters:{responsible_name:"Eduarda Rocha"},total:1} as Result,"Quantas atividades da Eduarda?");
 expect(text).toContain("Encontrei **1 atividade** de **Eduarda Rocha**");
 expect(text).not.toContain("atividade(s)");
});
