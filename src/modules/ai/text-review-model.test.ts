import {describe,it,expect} from "vitest";
import {prepareReview,reviewRequestSchema,writingCompletion} from "./text-review-model";
describe("revisão de escrita",()=>{
 it("protege valores, contas, links e e-mails antes da chamada e restaura sem alteração",()=>{
  const original="bom dia, pagar R$ 1.250,30 em 15/12/2026, conta: 12345-6. https://exemplo.com/a?x=2 financeiro@exemplo.com";
  const prepared=prepareReview([{id:"0",text:original}]);
  expect(JSON.stringify(prepared.segments)).not.toContain("1.250");
  expect(JSON.stringify(prepared.segments)).not.toContain("12345");
  expect(JSON.stringify(prepared.segments)).not.toContain("https://");
  expect(prepared.restore({segments:[{id:"0",text:prepared.segments[0].text.replace("bom dia","Bom dia")}],note:"Correção"}).segments[0].text).toBe(original.replace("bom dia","Bom dia"));
 });
 it("recusa credenciais e marcadores reservados",()=>{
  expect(()=>prepareReview([{id:"0",text:"senha: segredo"}])).toThrow(/credenciais/);
  expect(()=>prepareReview([{id:"0",text:"[[FORTUNO_0]]"}])).toThrow(/reservados/);
 });
 it("não aceita omitir, duplicar, mover ou alterar identificadores nem acrescentar números",()=>{
  const source=prepareReview([{id:"0",text:"pagar 10 amanhã"},{id:"1",text:"confirmar 20"}]);
  const run=(segments:unknown)=>source.restore({segments,note:""});
  expect(()=>run([{id:"0",text:"Pagar amanhã"},{id:"1",text:source.segments[1].text}])).toThrow(/identificadores/);
  expect(()=>run([...source.segments].reverse())).toThrow(/estrutura/);
  expect(()=>run([{id:"0",text:source.segments[0].text+" 30"},{id:"1",text:source.segments[1].text}])).toThrow(/número/);
  expect(()=>run(source.segments.slice(0,1))).toThrow(/trechos/);
 });
 it("mantém espaços nas bordas de nós formatados e trechos só de espaços",()=>{
  const source=prepareReview([{id:"0",text:"olá "},{id:"1",text:" mundo"},{id:"2",text:"  "}]);
  expect(source.restore({segments:[{id:"0",text:"Olá"},{id:"1",text:"Mundo"},{id:"2",text:""}],note:""}).segments.map(s=>s.text).join("")).toBe("Olá  Mundo  ");
 });
 it("limita volume, exige texto e recusa IDs repetidos",()=>{
  expect(reviewRequestSchema.safeParse({channel:"EMAIL",segments:[{id:"0",text:" "}]}).success).toBe(false);
  expect(reviewRequestSchema.safeParse({channel:"EMAIL",segments:[{id:"0",text:"a"},{id:"0",text:"b"}]}).success).toBe(false);
  expect(reviewRequestSchema.safeParse({channel:"WHATSAPP",segments:[{id:"0",text:"a".repeat(12001)}]}).success).toBe(false);
 });
});

it("complementos são opcionais e não incluem números, contas, links ou confirmações",()=>{expect(writingCompletion("Se precisar, estou à disposição.")).toBe("Se precisar, estou à disposição.");for(const value of ["Paguei 100","Confirmado","amanhã","conta: 123","https://x.test"]){expect(writingCompletion(value)).toBe("");}});
