
import {expect,it} from "vitest";
import {buildEmailMime,encodedEmailSubject} from "./mime";
const decode=(header:string)=>[...header.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map(match=>Buffer.from(match[1],"base64").toString("utf8")).join("");
it.each(["Reunião","Re: Emissão de nota — ação 💚","Informações "+"Áção".repeat(60)])("round trips UTF-8 subjects without changing the original subject: %s",subject=>{
 const encoded=encodedEmailSubject(subject);expect(decode(encoded)).toBe(subject);expect(encoded).not.toMatch(/[^\x00-\x7f]/);expect(encoded.split("\r\n ").every(word=>word.length<=75)).toBe(true);
});
it("keeps RFC message references ASCII and puts the encoded subject in the MIME header",()=>{
 const mime=buildEmailMime({from:"atendimento@example.test",to:"breno@example.test",subject:"Reunião",messageId:"<original@example.test>",references:"<earlier@example.test> <original@example.test>",text:"Olá, boa tarde",html:"<p>Olá, boa tarde</p>",attachments:[]});
 expect(mime).toContain("Subject: =?UTF-8?B?UmV1bmnDo28=?=");expect(mime).toContain("In-Reply-To: <original@example.test>");expect(mime).toContain("References: <earlier@example.test> <original@example.test>");expect(mime).not.toContain("ReuniÃ");expect(mime).toContain('charset="UTF-8"');
});
it("keeps ASCII or already encoded subjects and prevents header injection",()=>{
 expect(encodedEmailSubject("Re: Teste")).toBe("Re: Teste");expect(encodedEmailSubject("=?UTF-8?B?UmV1bmnDo28=?=")).toBe("=?UTF-8?B?UmV1bmnDo28=?=");
 expect(encodedEmailSubject("Reunião\r\nBcc: injected@example.test")).not.toContain("\r\nBcc:");
});
