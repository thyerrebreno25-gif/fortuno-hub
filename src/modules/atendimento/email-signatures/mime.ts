import {randomUUID} from "node:crypto";
import type {InlineEmailImage} from "./signature";
export type EmailAttachment={name:string;mimeType:string;size:number;base64:string};
const header=(value:string)=>value.replace(/[\r\n]+/g," ").trim();

/** RFC 2047: headers must stay ASCII even when the subject contains UTF-8. */
export function encodedEmailSubject(value:string){
 const clean=header(value);
 if(/^[\x20-\x7e]*$/.test(clean))return clean;
 const words:string[]=[];let chunk="";
 for(const character of clean){
  if(Buffer.byteLength(chunk+character,"utf8")>42){words.push("=?UTF-8?B?"+Buffer.from(chunk,"utf8").toString("base64")+"?=");chunk="";}
  chunk+=character;
 }
 if(chunk)words.push("=?UTF-8?B?"+Buffer.from(chunk,"utf8").toString("base64")+"?=");
 return words.join("\r\n ");
}

const filename=(value:string)=>value.replace(/[\r\n"]/g,"_").slice(0,180);
const base64Lines=(value:string)=>value.match(/.{1,76}/g)?.join("\r\n")||value;

// Shared by replies and future new-message composition. CID images are related
// to the HTML alternative, and are separate from the operator's attachments.
export function buildEmailMime(input:{from:string;to:string;cc?:string;bcc?:string;outboundMessageId?:string;subject:string;messageId?:string;references?:string;text:string;html:string;attachments:EmailAttachment[];inlineImages?:InlineEmailImage[]}){
 const mixed=`fortuno_mixed_${randomUUID()}`,alternative=`fortuno_alt_${randomUUID()}`,related=`fortuno_related_${randomUUID()}`;
 const images=input.inlineImages||[];
 const lines=[`From: ${header(input.from)}`,`To: ${header(input.to)}`,`Subject: ${encodedEmailSubject(input.subject)}`,
  ...(input.cc?[`Cc: ${header(input.cc)}`]:[]),...(input.bcc?[`Bcc: ${header(input.bcc)}`]:[]),...(input.outboundMessageId?[`Message-ID: ${header(input.outboundMessageId)}`]:[]),
  ...(input.messageId?[`In-Reply-To: ${header(input.messageId)}`]:[]),...(input.references?[`References: ${header(input.references)}`]:[]),
  "MIME-Version: 1.0",`Content-Type: multipart/mixed; boundary="${mixed}"`,"",`--${mixed}`,`Content-Type: multipart/alternative; boundary="${alternative}"`,"",`--${alternative}`,'Content-Type: text/plain; charset="UTF-8"',"Content-Transfer-Encoding: 8bit","",input.text,"",`--${alternative}`];
 if(images.length)lines.push(`Content-Type: multipart/related; boundary="${related}"`,"",`--${related}`);
 lines.push('Content-Type: text/html; charset="UTF-8"',"Content-Transfer-Encoding: 8bit","",input.html,"");
 for(const image of images){
  if(!/^[a-zA-Z0-9@._-]+$/.test(image.contentId)||image.mimeType!=="image/png")throw new Error("Assinatura de e-mail inválida.");
  lines.push(`--${related}`,`Content-Type: image/png; name="${filename(image.name)}"`,`Content-ID: <${image.contentId}>`,`Content-Disposition: inline; filename="${filename(image.name)}"`,"Content-Transfer-Encoding: base64","",base64Lines(image.base64),"");
 }
 if(images.length)lines.push(`--${related}--`,"");
 lines.push(`--${alternative}--`);
 for(const attachment of input.attachments){
  const originalName=filename(attachment.name),asciiName=originalName.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7e]/g,"_");
  const extended="UTF-8''"+encodeURIComponent(originalName);
  lines.push("",`--${mixed}`,`Content-Type: ${header(attachment.mimeType)}; name="${asciiName}"; name*=${extended}`,`Content-Disposition: attachment; filename="${asciiName}"; filename*=${extended}`,"Content-Transfer-Encoding: base64","",base64Lines(attachment.base64));
 }
 lines.push("",`--${mixed}--`,"");return lines.join("\r\n");
}
