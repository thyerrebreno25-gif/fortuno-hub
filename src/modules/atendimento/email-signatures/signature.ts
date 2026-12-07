import "server-only";
import {createHash} from "node:crypto";
import approvedAssets from "./approved-assets.json";
import {SIGNATURE_CATALOG} from "./catalog";

export type InlineEmailImage={name:string;mimeType:"image/png";base64:string;contentId:string};
export type ApprovedSignatureAsset={approvedAt:string;sha256:string;base64:string};
export type SignatureAssets=Readonly<Record<string,ApprovedSignatureAsset>>;
const escape=(value:string)=>value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");

export function buildEmailSignature(user:{email:string;name?:string|null},assets:SignatureAssets=approvedAssets){
 const userName=user.name||user.email||"Equipe Fortuno";
 const fallback={
  html:['<div style="margin-top:24px;color:#334155;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px">',"<div>Atenciosamente,</div>",`<div style="margin-top:6px;font-weight:700;color:#102a56">${escape(userName)}</div>`,'<div style="color:#64748b">Fortuno Gestão Financeira</div>',"</div>"].join(""),
  text:["Atenciosamente,",userName,"Fortuno Gestão Financeira"].join("\n"),
  inlineImages:[] as InlineEmailImage[],
 };
 const person=SIGNATURE_CATALOG.find(item=>item.email===user.email.trim().toLowerCase());
 const asset=person?assets[person.id]:undefined;
 // Only explicitly approved bytes for this operator can become an outgoing
 // signature. The approved assets are bundled, with no per-email remote fetch.
 if(!person||!asset||!Number.isFinite(Date.parse(asset.approvedAt))||!/^[a-f0-9]{64}$/.test(asset.sha256)||asset.base64.length>2000000||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(asset.base64))return fallback;
 const bytes=Buffer.from(asset.base64,"base64");
 if(bytes.length<24||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")return fallback;
 const scale=bytes.readUInt32BE(16)/575;
 if(![1,2,3].includes(scale)||bytes.readUInt32BE(20)!==185*scale||createHash("sha256").update(bytes).digest("hex")!==asset.sha256)return fallback;
 const contentId=`fortuno-signature-${person.id}-${asset.sha256.slice(0,16)}@hub`;
 const description=`${person.name} — ${person.title} — ${person.email} — Fortuno Gestão Financeira`;
 return {
  html:`<div style="margin-top:24px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#334155"><div style="margin-bottom:12px">Atenciosamente,</div><a href="https://www.fortunogestao.com.br" style="text-decoration:none"><img src="cid:${contentId}" width="575" height="185" alt="${escape(description)}" style="display:block;width:575px;max-width:100%;height:auto;border:0"></a></div>`,
  text:["Atenciosamente,",person.name,person.title,person.email,"Fortuno Gestão Financeira","+55 61 99109-7306","https://www.fortunogestao.com.br"].join("\n"),
  inlineImages:[{name:`assinatura-${person.id}.png`,mimeType:"image/png" as const,base64:asset.base64,contentId}],
 };
}
