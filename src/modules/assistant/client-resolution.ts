import { internalText } from "./internal-plan";
type Client={id:string;name:string;document?:string|null};
export type ClientResolution={kind:"resolved";client:Client}|{kind:"ambiguous";candidates:Client[]}|{kind:"none";explicit:boolean};
const STOP=new Set(["de","da","do","das","dos","e","ltda","me","epp","sa","s","a","servicos","servico","comercio","empresa","cliente","comunicacao","consultoria","marketing","digital","financeira","financeiro","tecnologia","informacao","administracao","construcao","construcoes","reformas","imoveis","studio","clinica","projetos"]);
function words(value:string){return internalText(value).split(" ").filter(t=>/^[a-z0-9]+$/.test(t)&&!STOP.has(t));}
export function resolveClientMention(prompt:string,clients:Client[],current?:Client|null):ClientResolution{
 const text=" "+internalText(prompt)+" ",compact=prompt.replace(/\D/g,""), tokens=new Set(words(prompt));
 const matches=clients.map(client=>{
  const full=internalText(client.name), core=words(client.name), document=client.document?.replace(/\D/g,"");
  const doc=Boolean(document&&document.length===14&&compact.includes(document));
  const exact=text.includes(" "+full+" ")||core.length>0&&text.includes(" "+core.join(" ")+" ");
  const matched=core.filter(t=>tokens.has(t));
  const strong=matched.filter(t=>t.length>=3||/^\d+$/.test(t));
  // A two-letter distinctive name (HB) may accompany another token. Never fuzzy-pick.
  const prefix=internalText(client.name).split(" ").slice(0,2).join(" ");
  const partial=matched.length>=2&&strong.length>=1 || matched.some(t=>t.length>=4)||prefix.length>=5&&text.includes(" "+prefix+" ");
  return {client,score:doc?10000:exact?1000+core.length:partial?matched.length:0};
 }).filter(row=>row.score>0);
 const documents=matches.filter(row=>row.score===10000);
 const exact=matches.filter(row=>row.score>=1000);
 const max=Math.max(0,...matches.map(row=>row.score));
 const candidates=documents.length?documents:exact.length?exact:matches.filter(row=>row.score===max);
 if(candidates.length===1)return {kind:"resolved",client:candidates[0].client};
 if(candidates.length>1)return {kind:"ambiguous",candidates:candidates.map(r=>r.client).slice(0,6)};
 const explicit=/\bcliente\s+(?!(?:selecionado|da conversa|no |na |em |que |tem |esta |ja |possui |com |sem |de |do |da )\b)[a-z0-9]/.test(text.trim())&&!/\b(?:deste|desse|este|esse|aquele) cliente\b/.test(text);
 if(!explicit&&current)return {kind:"resolved",client:current};
 return {kind:"none",explicit};
}
