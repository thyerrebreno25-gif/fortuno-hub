import {expect,it} from "vitest";
import {automaticWritingEligible,AUTOMATIC_WRITING_INTERVAL,AUTOMATIC_WRITING_PAUSE} from "./automatic-writing-model";
it("revisa rascunhos úteis sem enviar credenciais, textos vazios ou exceder limites",()=>{
 const segments=(text:string)=>[{id:"0",text}];
 expect(automaticWritingEligible(segments("Olá, bom dia! Podemos confirmar?"))).toBe(true);
 expect(automaticWritingEligible(segments("oi"))).toBe(false);
 expect(automaticWritingEligible(segments("senha: segredo para acessar"))).toBe(false);
 expect(automaticWritingEligible(segments("a".repeat(12001)))).toBe(false);
 expect(AUTOMATIC_WRITING_PAUSE).toBeGreaterThanOrEqual(2000);expect(AUTOMATIC_WRITING_INTERVAL).toBeGreaterThan(AUTOMATIC_WRITING_PAUSE);
});
