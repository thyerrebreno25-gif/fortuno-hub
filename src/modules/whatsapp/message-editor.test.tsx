import React from "react";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { WhatsAppMessageEditor, WhatsAppFormattedText } from "./message-editor";
it("provides visual native formatting controls and locks the editor for frozen messages",()=>{
 const html=renderToStaticMarkup(<MantineProvider><WhatsAppMessageEditor label="Mensagem" value="*Texto*" onChange={()=>{}} disabled/></MantineProvider>);
 for(const name of ["Negrito","Itálico","Tachado","Lista com marcadores","Lista numerada","Citação","Inserir seta"])expect(html).toContain(name);
 expect(html).toContain('contentEditable="false"');expect(html).not.toContain('aria-label="Sublinhado"');
});
it("previews only escaped formatting, never raw incoming HTML",()=>{
 const html=renderToStaticMarkup(<WhatsAppFormattedText text={'*Olá*\n<script>alert(1)</script>'}/>);
 expect(html).toContain("<strong>Olá</strong>");expect(html).not.toContain("<script>");
});
