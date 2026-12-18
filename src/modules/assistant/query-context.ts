
import {internalPeriod,internalText} from "./internal-plan";
import {findAssistantArea} from "./capabilities";
import {socialReply} from "./conversation";
type Message={role:string;metadata?:unknown};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const fields=["area","client_id","query","period_start","period_end","search_term","record_id","status","offset","responsible_name","email_view","email_box","unidentified"] as const;
/** Only filters and aggregate metadata, never raw rows, attachments or private readings. */
export function queryMemory(result:unknown){
 const r=record(result);
 if(typeof r.area!=="string")return undefined;
 const filters=record(r.filters),period=record(r.period);
 return {area:r.area,...(typeof r.total==="number"?{total:r.total}:{}),queriedAt:typeof r.queriedAt==="string"?r.queriedAt:undefined,
  filters:Object.fromEntries(fields.filter(k=>["string","number","boolean"].includes(typeof filters[k])).map(k=>[k,filters[k]])),
  period:typeof period.start==="string"&&typeof period.end==="string"?{start:period.start,end:period.end}:null};
}
export function lastHubQuery(history:Message[]){
 for(const m of [...history].reverse()){
  if(m.role!=="ASSISTANT")continue;
  const meta=record(m.metadata);
  for(const raw of [...(Array.isArray(meta.toolEvents)?meta.toolEvents:[])].reverse()){
   const e=record(raw),args=record(e.arguments),memory=record(e.queryContext);
   if(e.ok===false)continue;
   if(e.name!=="query_hub"){
    if(["get_client_financial_position","get_client_notion_access","get_client_overview","get_client_conta_azul_catalog","audit_client_financials","get_client_demand"].includes(String(e.name)))return null;
    continue;
   }
   if(typeof args.area!=="string")continue;
   const filters=record(memory.filters),period=record(memory.period);
   const merged:Record<string,unknown>={...args,...filters,...(typeof period.start==="string"?{period_start:period.start,period_end:period.end}:{})};
   return {args:Object.fromEntries(fields.filter(k=>["string","number","boolean"].includes(typeof merged[k])).map(k=>[k,merged[k]])),memory:queryMemory({...memory,filters})||{}};
  }
 }
 return null;
}
export function isQueryContinuation(prompt:string,history:Message[]){
 const text=internalText(prompt),last=lastHubQuery(history);
 if(!last||socialReply(prompt)||/\b(?:escreva|redija|reescreva|corrija|revise|melhore o texto|sua conversa|converse comigo)\b/.test(text))return false;
 if(/^(?:e|agora|tambem)(?: para)? (?:todos os clientes|todas as empresas|visao geral)$/.test(text))return true;
 const area=findAssistantArea(prompt);
 if(area?.live&&area.live!==last.args.area)return false;
 if(/^(?:e )?(?:agora|tudo bem|bom dia|boa tarde|boa noite)$/.test(text))return false;
 return /^(?:e\b|agora\b|tambem\b|mas\b|entao\b|dess[ae]s?\b|desses?\b|dessas?\b|del[ae]s?\b|as mesmas\b|os mesmos\b|retom|voltando\b)/.test(text)||
  /\b(?:essas?|esses?|delas?|deles?|mesm[oa]s?|numero mudou|esta errado|nao bate|confere de novo|confira novamente)\b/.test(text)||/^(?:quais sao|quantas? (?:ela|ele|a |o )|quantos? (?:ela|ele|a |o )|continue|proxima pagina|mais resultados)\b/.test(text);
}
export function clearsClientContext(prompt:string){return /\b(?:todos os clientes|todas as empresas|independente (?:do|de) cliente|sem filtrar (?:por )?cliente)\b/.test(internalText(prompt))||/^(?:(?:e|agora|voltar|volte)(?: para)? (?:a )?)?visao geral$/.test(internalText(prompt));}
export function normalizeHubQuery(args:Record<string,unknown>,prompt:string,history:Message[],now=new Date(),resolvedClient?:{id:string}|null){
 if(!["tasks","email","whatsapp"].includes(String(args.area)))return args;
 const current=internalText(prompt),prior=lastHubQuery(history),follow=prior?.args.area===args.area&&isQueryContinuation(prompt,history);
 const result={...args};
 const source:Record<string,unknown>=follow?prior!.args:{};
 // A person name is a filter, never a content search. Validate it against the authorized members server-side.
 const name=current.match(/^(?:e|agora|tambem)\s+(?:(?:as|os|a|o)\s+)?(?:d[ao]\s+)?([a-z]+(?: [a-z]+){0,3})$/)?.[1];
 const reserved=/\b(?:por|que|porque|motivo|numero|agora|favor|percentual|quais|sao|tem|tinha|mostre|liste|detalhe|continue|proxima|pagina|mais|resultados|somente|apenas|sem|com|isso|ela|ele|elas|eles|novamente|hoje|ontem|amanha|tarefas?|atividades?|pendentes?|abertas?|atrasadas?|concluidas?|finalizadas?|impedidas?|todas?|todos?|minhas?|meus?|mes|semana|total|quantas?|quantos?|essas?|esses?)\b/;
 const changedPerson=name&&!reserved.test(name)?name:null;
 const allPeople=/\b(?:todos os (?:operadores|colaboradores|responsaveis)|toda a equipe|geral|independente do operador)\b/.test(current);
 const personal=/\b(?:minhas?|meus?)\b/.test(current);
 if(follow){
  for(const key of ["client_id","search_term","record_id","status","period_start","period_end","responsible_name","email_view","email_box","unidentified"]){
   if(source[key]!==undefined)result[key]=source[key];
  }
  result.offset=/\b(?:continue|proxima|mais resultados)\b/.test(current)&&typeof args.offset==="number"?args.offset:0;
  const newPerson=internalText(String(args.responsible_name||""));
  if(newPerson&&(current.includes(newPerson)||new RegExp("\\b"+newPerson.split(" ")[0]+"\\b").test(current)))result.responsible_name=args.responsible_name;
  if(args.client_id&&args.client_id!==source.client_id)result.client_id=args.client_id;
  const newSearch=internalText(String(args.search_term||""));
  if(newSearch&&current.includes(newSearch))result.search_term=args.search_term;
  if(args.record_id&&args.record_id!==source.record_id)result.record_id=args.record_id;
 }
 if(args.area==="email"&&/\b(?:caixa geral|todos os e ?mails|toda a caixa)\b/.test(current)){result.unidentified=false;result.email_view="GENERAL";result.email_box="";result.client_id="";}
 if(args.area==="email"&&/\bnao identificad[oa]s?\b/.test(current)){result.unidentified=true;result.client_id="";result.search_term="";result.record_id="";}
 if(changedPerson&&(!resolvedClient||args.client_id!==resolvedClient.id)){result.responsible_name=changedPerson;result.search_term="";result.record_id="";}
 if(allPeople||personal)result.responsible_name="";
 if(clearsClientContext(prompt))result.client_id="";
 const period=internalPeriod(prompt,now);
 if(period){result.period_start=period.start;result.period_end=period.end;}
 const pendingNegation=/\b(?:nao (?:foram |estao )?concluid[oa]s?|a fazer|por fazer|restantes)\b/.test(current);
 const unblocked=/\b(?:sem impedimento|nao impedid[oa]s?)\b/.test(current);
 const compareStatuses=!pendingNegation&&/\b(?:abert[oa]s?|pendentes?)\b/.test(current)&&/\b(?:concluid[oa]s?|finalizad[oa]s?)\b/.test(current);
 const status=args.area!=="tasks"?null:unblocked?"PENDING_UNBLOCKED":pendingNegation?"PENDING":/\b(?:impedid[oa]s?|bloquead[oa]s?)\b/.test(current)?"BLOCKED":
  /\b(?:concluid[oa]s?|realizad[oa]s?|finalizad[oa]s?)\b/.test(current)?"COMPLETED":
  /\b(?:abert[oa]s?|pendentes?|atrasad[oa]s?|vencid[oa]s?)\b/.test(current)?(/\bsem impedimento\b/.test(current)?"PENDING_UNBLOCKED":"PENDING"):null;
 if(status&&!compareStatuses)result.status=status;
 if(/\b(?:todos os status|todas as situacoes)\b/.test(current))result.status="";
 // Preserve semantics without carrying an old person's name into a new query.
 const priorOverdue=follow&&/\b(?:atrasad|vencid)/.test(internalText(String(source.query||"")));
 const priorPersonal=follow&&/\b(?:minhas?|meus?)\b/.test(internalText(String(source.query||"")))&&!result.responsible_name&&!allPeople;
 const scopeHint=priorPersonal?/\bminha (?:equipe|squad|time)\b/.test(internalText(String(source.query||"")))?"minha equipe":"minhas atividades":"";
 const changesView=Boolean(status)||/\b(?:todas|todos)\b/.test(current);
 result.query=[compareStatuses?String(args.query||prompt):prompt,follow&&priorOverdue&&!changesView?"atividades atrasadas":"",personal?"minhas atividades":scopeHint].filter(Boolean).join(" — ");
 if(args.area==="tasks"&&follow&&!period&&/\b(?:atrasad[oa]s?|vencid[oa]s?)\b/.test(current)&&!/\b(?:dessas?|desses?|mesmas?)\b/.test(current)){result.period_start="";result.period_end="";}
 return result;
}
