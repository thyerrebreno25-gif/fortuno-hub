import { expect, it } from "vitest";
import { messageFormatHtml, serializeMessageFormat } from "./message-format";
const text=(value:string)=>({tag:"text",text:value});
it("serializes visual formatting to native WhatsApp text rather than HTML",()=>{
 expect(serializeMessageFormat([{tag:"div",children:[{tag:"strong",children:[text("Bom dia")]},text(" "),{tag:"em",children:[text("equipe")]},text("! "),{tag:"s",children:[text("antigo")]}]}])).toBe("*Bom dia* _equipe_! ~antigo~");
});
it("serializes bullet lists, numbered lists, quotes and arrows with line breaks",()=>{
 expect(serializeMessageFormat([{tag:"ul",children:[{tag:"li",children:[text("Primeiro")]},{tag:"li",children:[text("Segundo")]}]},{tag:"ol",start:3,children:[{tag:"li",children:[text("Terceiro")]}]},{tag:"blockquote",children:[text("Confira") ]},{tag:"div",children:[text("→ Ação")]}])).toBe("- Primeiro\n- Segundo\n3. Terceiro\n> Confira\n→ Ação");
});
it("keeps empty paragraphs and formatted whitespace readable",()=>{
 expect(serializeMessageFormat([{tag:"div",children:[text("A")]},{tag:"div",children:[{tag:"br"}]},{tag:"div",children:[text("B")]}])).toBe("A\n\nB");
 expect(serializeMessageFormat([{tag:"b",children:[text(" palavra ")]}])).toBe(" *palavra* ");
});
it("ignores embedded content and escapes HTML in visual messages",()=>{
 expect(serializeMessageFormat([{tag:"script",children:[text("alert(1)")]},{tag:"img"},text("Mensagem")])).toBe("Mensagem");
 const html=messageFormatHtml('*<img src=x onerror=alert(1)>*\n- Item\n> Trecho');
 expect(html).toContain("<strong>&lt;img"); expect(html).not.toContain("<img"); expect(html).toContain("<ul><li>Item</li></ul>"); expect(html).toContain("<blockquote>Trecho</blockquote>");
});
it("preserves existing inline and fenced code without formatting its contents",()=>{
 const ticks=String.fromCharCode(96).repeat(3);
 expect(messageFormatHtml(ticks+"literal *texto*"+ticks)).toContain('data-wa-mono="true">literal *texto*</code>');
 expect(messageFormatHtml(ticks+"\n*literal*\n"+ticks)).toContain("<pre>\n*literal*\n</pre>");
 expect(serializeMessageFormat([{tag:"pre",children:[text("\n*literal*\n")]}])).toBe(ticks+"\n*literal*\n"+ticks);
});

it("keeps an empty fenced block without introducing another blank line",()=>{const ticks=String.fromCharCode(96).repeat(3);expect(messageFormatHtml(ticks+"\n"+ticks)).toBe("<pre>\n</pre>");});
