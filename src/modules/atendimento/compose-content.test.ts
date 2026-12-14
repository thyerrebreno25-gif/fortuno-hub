import {expect,it} from "vitest";
import {emailRecipients,renderEmailContent,composeFileInfo} from "./compose-content";
it("keeps public and hidden recipients separate and deduplicates across fields",()=>{
 expect(emailRecipients({to:["Ana@example.com","ana@example.com"],cc:["cc@example.com"],bcc:["hidden@example.com","CC@example.com"]})).toEqual({to:["ana@example.com"],cc:["cc@example.com"],bcc:["hidden@example.com"]});
});
it.each(["no-email","x@example.com\r\nBcc:inject@example.com","x@nodomain","x@example com"])("rejects invalid recipients (%s)",value=>expect(()=>emailRecipients({to:[value]})).toThrow());
it("supports a hidden-only recipient without leaking it into the visible fields",()=>expect(emailRecipients({to:[],bcc:["hidden@example.com"]})).toEqual({to:[],cc:[],bcc:["hidden@example.com"]}));
it("requires a recipient and bounds the recipient count",()=>{expect(()=>emailRecipients({to:[]})).toThrow();expect(()=>emailRecipients({to:Array.from({length:101},(_,n)=>n+"@example.com")})).toThrow();});
it("renders formatting, lists, colors and safe links while escaping raw text",()=>{
 const body=renderEmailContent([{tag:"p",children:[{tag:"b",children:[{text:"Olá <script>"}]}]},{tag:"ul",children:[{tag:"li",children:[{tag:"a",href:"https://example.com",children:[{text:"Link"}]}]}]},{tag:"span",color:"#aa1122",children:[{text:"Cor"}]}]);
 expect(body.html).toContain("<b>Olá &lt;script&gt;</b>");expect(body.html).toContain("<ul><li><a href=");expect(body.html).toContain('style="color:#aa1122"');expect(body.text).toContain("Olá <script>\nLink");
});
it.each(["javascript:alert(1)","data:text/html,x"])("rejects unsafe links (%s)",href=>expect(()=>renderEmailContent([{tag:"a",href,children:[{text:"unsafe"}]}])).toThrow());
it("rejects active markup and excessive text",()=>{expect(()=>renderEmailContent([{tag:"script",children:[]}])).toThrow();expect(()=>renderEmailContent([{text:"a".repeat(50001)}])).toThrow();});
it.each([["fatura.pdf","application/pdf"],["Despesas.xls","application/vnd.ms-excel"],["Planilha.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],["imagem.png","image/png"]])("recognizes %s for attachment", (name,mimeType)=>expect(composeFileInfo(name,500)).toMatchObject({mimeType,size:500}));
it("rejects empty, oversized and malformed attachments",()=>{expect(()=>composeFileInfo("x.pdf",0)).toThrow();expect(()=>composeFileInfo("x.xls",15*1024*1024+1)).toThrow();expect(()=>composeFileInfo("x\r\nInjected",10)).toThrow();});
