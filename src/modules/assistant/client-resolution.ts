import { internalText } from "./internal-plan";
export type AssistantClientIdentity={id:string;name:string;document?:string|null;serviceAliases?:string|null};
export type ClientResolution={kind:"resolved";client:AssistantClientIdentity}|{kind:"ambiguous";candidates:AssistantClientIdentity[]}|{kind:"none";explicit:boolean};
const STOP=new Set(["de","da","do","das","dos","e","ltda","me","epp","sa","s","a","servicos","servico","comercio","empresa","cliente","comunicacao","consultoria","marketing","digital","financeira","financeiro","tecnologia","informacao","administracao","construcao","construcoes","reformas","imoveis","studio","clinica","projetos","conta","contas","banco","bancos","dados","acesso","acessos","notion","agencia","saldo","saldos","receber","pagar"]);
function words(value:string){return internalText(value).split(" ").filter(t=>/^[a-z0-9]+$/.test(t)&&!STOP.has(t));}
export function clientIdentityNames(client:AssistantClientIdentity){return [client.name,...(client.serviceAliases||"").split(/[,;\n]/)].map(internalText).filter(Boolean);}
function padded(value:string){return " "+value+" ";}
export function resolveClientMention(prompt:string,clients:AssistantClientIdentity[],current?:AssistantClientIdentity|null,options?:{operationalContext?:boolean}):ClientResolution{
 const normalized=internalText(prompt),compact=prompt.replace(/\D/g,"");
 // A named client takes precedence over incidental words elsewhere in the question.
 const named=normalized.match(/\bcliente\s+(.+?)(?=\s+(?:no notion|na conta|no banco|em |e (?:busque|procure|traga|consulte))|$)/)?.[1]||"";
 const tail=normalized.split(/\b(?:busque|procure|consulte|pesquise)\b/)[0].trim().replace(/\s+e$/,"");
 const references=[...tail.matchAll(/\b(?:da|do)\s+([a-z0-9][a-z0-9 ]*?)(?=\s+(?:da|do)\s+|$)/g)];
 const last=references.at(-1)?.[1]||"";
 const bankOrContext=/^(?:bradesco|itau|santander|inter|nubank|sicoob|sicredi|cora|btg|caixa|brb|banco do brasil|cliente|conversa|hub|notion|conta azul|mes|dia|equipe|time|squad|colaborador|operador|ano|semana|sistema|plataforma|empresa)(?: |$)/.test(last);
 const inferred=!named&&!bankOrContext?last:"";
 const explicit=Boolean(named&&!/^(?:selecionado|da conversa|no |na |em |que |tem |esta |ja |possui |com |sem |de |do |da )/.test(named))&&!/\b(?:deste|desse|este|esse|aquele) cliente\b/.test(normalized);
 const operationalContext=options?.operationalContext||/\b(?:tarefas?|atividades?|pendencias?|colaborador[ae]s?|operador[ae]s?|equipe|squad)\b/.test(normalized);
 const target=explicit?named:inferred||normalized,tokens=new Set(words(target));
 const matches=clients.map(client=>{
  const document=client.document?.replace(/\D/g,"");
  const doc=Boolean(document&&document.length===14&&compact.includes(document));
  const names=clientIdentityNames(client);
  const scores=names.map(label=>{
   const core=words(label),matched=core.filter(t=>tokens.has(t));
   const exact=(!explicit||padded(target).includes(padded(label)))&&(core.length>0||explicit)&&padded(target).includes(padded(label));
   // D.Linea / D'Linea are the same normalized name; spelling approximations aren't.
   if(exact)return 1000+core.length;
   const strong=matched.filter(t=>t.length>=3||/^\d+$/.test(t));
   const prefix=label.split(" ").slice(0,2).join(" ");
   const namedPrefix=!STOP.has(label.split(" ")[0])&&prefix.length>=5&&padded(target).includes(padded(prefix));
   const partial=namedPrefix||matched.length>=2&&strong.length>=1||matched.some(t=>t.length>=4);
   return partial?Math.max(1,matched.length):0;
  });
  return {client,score:doc?10000:Math.max(0,...scores)};
 }).filter(row=>row.score>0);
 const max=Math.max(0,...matches.map(row=>row.score));
 const candidates=matches.filter(row=>row.score===max);
 if(candidates.length===1)return {kind:"resolved",client:candidates[0].client};
 if(candidates.length>1)return {kind:"ambiguous",candidates:candidates.map(r=>r.client).slice(0,6)};
 if(current&&/\b(?:deste|desse|este|esse|aquele) cliente\b/.test(normalized))return {kind:"resolved",client:current};
 if(!explicit&&operationalContext)return {kind:"none",explicit:false};
 const bankFollowUp=/\b(?:bradesco|itau|santander|inter|nubank|sicoob|sicredi|cora|btg|caixa|brb)\b/.test(normalized)&&!explicit;
 if(bankFollowUp&&!inferred&&current)return {kind:"resolved",client:current};
 if(!explicit&&!inferred&&current&&/^(?:e |desse |deste |dessa |desta |nesse |neste |nessa |nesta |agora |tambem |qual |quanto |quais |como |me |busque |procure |consulte )/.test(normalized)&&!/\b(?:da|do|de)\s+(?:cliente\s+)?[a-z][a-z0-9]*\s*$/.test(normalized))return {kind:"resolved",client:current};
 // Unknown names after "da/do" must not silently reuse yesterday's client.
 return {kind:"none",explicit:explicit||Boolean(inferred)||Boolean(current&&/\b(?:da|do|de)\s+[a-z][a-z0-9]*\s*$/.test(normalized))};
}

export function resolveClientClarification(prompt:string,candidates:AssistantClientIdentity[]):ClientResolution|null{
 const text=internalText(prompt);
 if(text.length>120||/\b(?:qual|quais|quanto|busque|procure|mostre|saldo|acesso|notion|pagar|receber|tarefa|atividade)\b/.test(text))return null;
 const number=text.match(/^(?:(?:e|a|o|unidade|essa|esse|numero)\s*)*(\d{1,4})$/)?.[1];
 if(number){
  const matches=candidates.filter(c=>new RegExp("\\b0*"+Number(number)+"\\b").test(internalText(c.name)));
  return matches.length===1?{kind:"resolved",client:matches[0]}:null;
 }
 const result=resolveClientMention(prompt,candidates);
 return result.kind==="resolved"?result:null;
}
export function pendingClientClarification(history:Array<{role:string;metadata?:unknown}>){
 const last=[...history].reverse().find(m=>m.role==="ASSISTANT");
 const metadata=last?.metadata as {clientClarification?:{prompt?:unknown;candidateIds?:unknown}}|undefined;
 const pending=metadata?.clientClarification;
 return typeof pending?.prompt==="string"&&pending.prompt.length<=12000&&Array.isArray(pending.candidateIds)&&pending.candidateIds.length<=6?{prompt:pending.prompt,candidateIds:pending.candidateIds.filter((id):id is string=>typeof id==="string")}:null;
}
