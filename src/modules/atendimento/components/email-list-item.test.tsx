import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { EmailListItem, type EmailListTicket } from "./email-list-item";
const ticket: EmailListTicket = { id: "t", subject: "Documento recebido", senderEmail: "fornecedor@example.test", lastMessageAt: "2026-12-04T12:00:00Z", status: "IN_PROGRESS", isUnread: true };
it("distinguishes unread, read and selected without relying on color alone", () => { const unread = renderToStaticMarkup(<EmailListItem ticket={ticket} selected={false} onOpen={() => { }}/>); expect(unread).toContain('aria-label="Não lido: Documento recebido"'); expect(unread).toContain('data-unread="true"'); const read = renderToStaticMarkup(<EmailListItem ticket={{ ...ticket, isUnread: false }} selected onOpen={() => { }}/>); expect(read).toContain('aria-label="Lido: Documento recebido"'); expect(read).toContain('aria-pressed="true"'); expect(read).toContain('Visualizado por você'); expect(read).toContain('Em atendimento'); });
it("keeps sender, subject, preview, client, date and read state in the expanded inbox row", () => {
 const html=renderToStaticMarkup(<EmailListItem ticket={{...ticket,senderName:"Fornecedor",subject:"<script>Documento</script>",snippet:"Nota disponível",client:{name:"Cliente Exemplo"}}} expanded selected={false} onOpen={()=>{}}/>);
 for(const value of ["Fornecedor","Nota disponível","Cliente Exemplo","2026-12-04T12:00:00Z",'data-unread="true"'])expect(html).toContain(value);
 expect(html).toContain("&lt;script&gt;Documento&lt;/script&gt;");expect(html).not.toContain("<script>");
 expect(html.match(/<button/g)).toHaveLength(1);
});
it("provides a checkbox separate from the reading button and exposes checked and disabled states",()=>{
 const html=renderToStaticMarkup(<EmailListItem ticket={ticket} checked onToggle={()=>{}} selectionDisabled selected={false} onOpen={()=>{}}/>);
 expect(html).toContain('type="checkbox"');expect(html).toContain('aria-label="Selecionar e-mail: Documento recebido"');expect(html).toContain('checked=""');expect(html).toContain('disabled=""');
 expect(html.indexOf('</label>')).toBeLessThan(html.indexOf('<button'));
});
it("keeps quick archive separate from opening the email and available with individual selection",()=>{
 const html=renderToStaticMarkup(<EmailListItem ticket={ticket} onArchive={()=>{}} onToggle={()=>{}} selected={false} onOpen={()=>{}}/>);
 expect(html).toContain('data-archivable="true"');expect(html).toContain('aria-label="Arquivar e-mail: Documento recebido"');expect(html).toContain('title="Arquivar sem abrir"');expect(html).toContain('type="checkbox"');
 expect(html.match(/<button/g)).toHaveLength(2);expect(html.indexOf('aria-label="Arquivar e-mail:')).toBeGreaterThan(html.indexOf('</button>'));
});
it("disables the quick action while saving or when the email cannot be edited",()=>{
 const html=renderToStaticMarkup(<EmailListItem ticket={ticket} onArchive={()=>{}} selectionDisabled selected={false} onOpen={()=>{}}/>);
 expect(html).toMatch(/aria-label="Arquivar e-mail: Documento recebido"[^>]*disabled=""/);
 const readonly=renderToStaticMarkup(<EmailListItem ticket={ticket} selected={false} onOpen={()=>{}}/>);expect(readonly).not.toContain('aria-label="Arquivar e-mail:');
});

it('offers mark-as-unread directly on a row without opening or edit permission',()=>{const html=renderToStaticMarkup(<EmailListItem ticket={{...ticket,isUnread:false}} onMarkUnread={()=>{}} selectionDisabled selected={false} onOpen={()=>{}}/>);expect(html).toContain('Marcar como não lido: Documento recebido');expect(html).toContain('data-unread-action="true"');expect(html.match(/<button/g)).toHaveLength(2);expect(html.indexOf('Marcar como não lido:')).toBeGreaterThan(html.indexOf('</button>'));});
