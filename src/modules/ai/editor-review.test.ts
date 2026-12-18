import {expect,it} from "vitest";
import {reviewCaretOffset} from "./editor-review";
it("mantém a posição de edição ao corrigir prefixo e pontuação",()=>{
 expect(reviewCaretOffset("ola tudo bem","Olá, tudo bem",12)).toBe(13);
 expect(reviewCaretOffset("oi mundo","Oi mundo!",2)).toBe(2);
 expect(reviewCaretOffset("bom dia","Bom dia",7)).toBe(7);
 expect(reviewCaretOffset("  olá","  Olá",1)).toBe(1);
});
