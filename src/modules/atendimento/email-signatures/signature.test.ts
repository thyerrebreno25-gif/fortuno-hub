import {beforeAll,expect,it,vi} from "vitest";
import sharp from "sharp";
import {createHash} from "node:crypto";
vi.mock("server-only",()=>({}));
import {buildEmailSignature,type ApprovedSignatureAsset} from "./signature";
import {SIGNATURE_CATALOG} from "./catalog";
import {buildEmailMime} from "./mime";
let asset:ApprovedSignatureAsset;
beforeAll(async()=>{const bytes=await sharp({create:{width:575,height:185,channels:3,background:"#123456"}}).png().toBuffer();asset={approvedAt:"2026-12-07T20:00:00Z",sha256:createHash("sha256").update(bytes).digest("hex"),base64:bytes.toString("base64")};});
it("loads the exact approved signature for all fourteen operators",()=>{
 const hashes=new Set<string>();
 for(const person of SIGNATURE_CATALOG){const result=buildEmailSignature({email:person.email,name:person.name});expect(result.inlineImages).toHaveLength(1);expect(result.html).toContain(`cid:${result.inlineImages[0].contentId}`);expect(result.html).toContain('width="575" height="185"');expect(result.text).toContain(person.email);expect(result.text).toContain(person.title);const bytes=Buffer.from(result.inlineImages[0].base64,"base64");expect(bytes.readUInt32BE(16)).toBe(1150);expect(bytes.readUInt32BE(20)).toBe(370);hashes.add(createHash("sha256").update(bytes).digest("hex"));}
 expect(hashes.size).toBe(14);
});
it("keeps an operator without approved artwork on the text fallback",()=>{
 for(const person of SIGNATURE_CATALOG){const result=buildEmailSignature({email:person.email,name:person.name},{});expect(result.inlineImages).toHaveLength(0);expect(result.html).not.toContain("cid:");expect(result.text).toBe(`Atenciosamente,\n${person.name}\nFortuno Gestão Financeira`);}
});
it("selects an approved signature by authenticated email, never by a matching display name",()=>{
 const assets={"brunna-sousa":asset};
 const approved=buildEmailSignature({email:" BRUNNA@fortunogestao.com.br ",name:"Display name"},assets);
 expect(approved.inlineImages).toHaveLength(1);expect(approved.html).toContain("Brunna Sousa");expect(approved.text).toContain("Supervisora Financeira");expect(approved.html).toContain(`cid:${approved.inlineImages[0].contentId}`);
 expect(buildEmailSignature({email:"another@example.test",name:"Brunna Sousa"},assets).inlineImages).toHaveLength(0);
});
it("rejects drafts, changed bytes and invalid image data even for a known operator",()=>{
 for(const patch of [{approvedAt:""},{sha256:"a".repeat(64)},{base64:"not-base64!"},{base64:""},{base64:Buffer.alloc(24).toString("base64")}])expect(buildEmailSignature({email:SIGNATURE_CATALOG[0].email},{"brunna-sousa":{...asset,...patch}}).inlineImages).toHaveLength(0);
});
it("escapes unknown operator names in the existing text fallback",()=>{
 const result=buildEmailSignature({email:"other@example.test",name:'<img src=x onerror="bad">'});expect(result.html).not.toContain("<img");expect(result.html).toContain("&lt;img");
});
it("keeps the CID image inside the HTML alternative and the PDF as a regular attachment",()=>{
 const signature=buildEmailSignature({email:SIGNATURE_CATALOG[0].email},{"brunna-sousa":asset});
 const mime=buildEmailMime({from:"Fortuno <suporte@example.test>",to:"cliente@example.test",subject:"Resposta",messageId:"<original@example.test>",references:"<earlier@example.test>",text:signature.text,html:signature.html,inlineImages:signature.inlineImages,attachments:[{name:"documento.pdf",mimeType:"application/pdf",size:3,base64:"YWJj"}]});
 const related=mime.match(/boundary="(fortuno_related_[^"]+)"/)![1],alt=mime.match(/boundary="(fortuno_alt_[^"]+)"/)![1];
 expect(mime).toContain(`Content-ID: <${signature.inlineImages[0].contentId}>`);
 expect(mime).toContain('Content-Disposition: inline; filename="assinatura-brunna-sousa.png"');
 expect(mime.indexOf("Content-ID:")).toBeLessThan(mime.indexOf(`--${related}--`));expect(mime.indexOf(`--${related}--`)).toBeLessThan(mime.indexOf(`--${alt}--`));
 expect(mime.indexOf(`--${alt}--`)).toBeLessThan(mime.indexOf('Content-Disposition: attachment; filename="documento.pdf"'));
 expect(mime).toContain("In-Reply-To: <original@example.test>");expect(mime).toContain("References: <earlier@example.test>");
});
it("builds ordinary messages without reply headers or a related section when signatures are disabled",()=>{
 const mime=buildEmailMime({from:"a@example.test",to:"b@example.test",subject:"Teste",text:"Corpo",html:"<p>Corpo</p>",attachments:[]});
 expect(mime).not.toContain("Content-ID:");expect(mime).not.toContain("multipart/related");expect(mime).not.toContain("In-Reply-To:");expect(mime).toContain("multipart/alternative");
});
it("does not allow an image CID or a header to inject additional message headers",()=>{
 expect(()=>buildEmailMime({from:"a",to:"b",subject:"test",text:"",html:"",attachments:[],inlineImages:[{name:"s.png",mimeType:"image/png",base64:"YWJj",contentId:"bad\r\nBcc: third@example.test"}]})).toThrow();
 expect(buildEmailMime({from:"a",to:"b",subject:"test\r\nBcc: third@example.test",text:"",html:"",attachments:[]})).not.toContain("\r\nBcc:");
});
