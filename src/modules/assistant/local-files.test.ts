import {describe,it,expect} from "vitest";
import {parseLocalAssistantFiles} from "./local-files";
import {notionViewRestrictsClient} from "./notion-scope";
describe("documentos encaminhados sem upload externo",()=>{
 it("encaminha só metadados de documentos reconhecidos e valida limites",()=>{
  expect(parseLocalAssistantFiles([{name:"Fatura Itau.pdf",size:15*1024*1024,type:"application/pdf"}],"")[0].readerIntent?.reader).toBe("INVOICE");
  expect(()=>parseLocalAssistantFiles([{name:"Extrato.ofx",size:10,type:"application/octet-stream"}],"")).toThrow("leitor");
  expect(()=>parseLocalAssistantFiles([{name:"unknown.pdf",size:10,type:"application/pdf"}],"")).toThrow("leitor");
  expect(()=>parseLocalAssistantFiles([{name:"fatura.pdf",size:16*1024*1024,type:"application/pdf"}],"")).toThrow();
 });
});
describe("restrições de bases vinculadas do Notion",()=>{
 const id="11111111-1111-4111-8111-111111111111";
 it("aceita somente vínculo positivo com o cliente",()=>{
  expect(notionViewRestrictsClient({relation:{contains:id}},id,"Exemplo")).toBe(true);
  expect(notionViewRestrictsClient({property:"Cliente",rich_text:{equals:"Exemplo"}},id,"Exemplo")).toBe(true);
  expect(notionViewRestrictsClient({property:"Ativo",checkbox:{equals:true}},id,"Exemplo")).toBe(false);
  expect(notionViewRestrictsClient({relation:{does_not_contain:id}},id,"Exemplo")).toBe(false);
 });
 it("não aceita OR que inclua outros clientes",()=>{
  expect(notionViewRestrictsClient({or:[{relation:{contains:id}},{checkbox:{equals:true}}]},id,"Exemplo")).toBe(false);
  expect(notionViewRestrictsClient({and:[{relation:{contains:id}},{checkbox:{equals:true}}]},id,"Exemplo")).toBe(true);
 });
});
