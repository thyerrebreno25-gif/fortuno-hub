import {randomUUID} from "node:crypto";
import type {InlineEmailImage} from "./signature";
export type EmailAttachment={name:string;mimeType:string;size:number;base64:string};
const header=(value:string)=>value.replace(/[\r\n]+/g," ").trim();
const filename=(value:string)=>value.replace(/[\r\n"]/g,"_").slice(0,180);
const base64Lines=(value:string)=>value.match(/.{1,76}/g)?.join("\r\n")||value;

// Shared by replies and future new-message composition. CID images are related
// to the HTML alternative, and are separate from the operator's attachments.
export function buildEmailMime(input:{from:string;to:string;subject:string;messageId?:string;references?:string;text:string;html:string;attachments:EmailAttachment[];inlineImages?:InlineEmailImage[]}){
 const mixed=`fortuno_mixed_${randomUUID()}`,alternative=`fortuno_alt_${randomUUID()}`,related=`fortuno_related_${randomUUID()}`;
 const images=input.inlineImages||[];
 const lines=[`From: ${header(input.from)}`,`To: ${header(input.to)}`,`Subject: ${header(input.subject)}`,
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
 for(const attachment of input.attachments)lines.push("",`--${mixed}`,`Content-Type: ${header(attachment.mimeType)}; name="${filename(attachment.name)}"`,`Content-Disposition: attachment; filename="${filename(attachment.name)}"`,"Content-Transfer-Encoding: base64","",base64Lines(attachment.base64));
 lines.push("",`--${mixed}--`,"");return lines.join("\r\n");
}
