import {HUB_AREA_MODULE} from "./capabilities";
const internalText=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9/ -]+/g," ").replace(/\s+/g," ").trim();
export function socialReply(prompt:string,userName?:string|null){
 const text=internalText(prompt).replace(/^(?:assistente|fortuno)\s+/,"").replace(/\s+(?:assistente|fortuno)$/,"");
 if(/^(?:obrigad[oa](?: mesmo)?|muito obrigad[oa]|valeu|perfeito|show|beleza|entendi|ok|certo|t[aá] bom|otimo)(?: (?:viu|pela ajuda))?$/.test(text))return "Por nada! Se precisar de mais alguma coisa, é só me chamar.";
 if(/^(?:(?:oi+|ola|opa|e ai|bom dia|boa tarde|boa noite)(?: tudo (?:bem|bom)| como (?:vai|voce esta))?|tudo (?:bem|bom)|como (?:vai|voce esta))$/.test(text)){
  const greeting=/bom dia/.test(text)?"Bom dia":/boa tarde/.test(text)?"Boa tarde":/boa noite/.test(text)?"Boa noite":"Oi";
  const first=userName?.trim().split(/\s+/)[0];
  return greeting+(first?", "+first:"")+"! "+(/tudo|como/.test(text)?"Tudo certo por aqui. ":"")+"Como posso te ajudar hoje?";
 }
 if(/^(?:pode me ajudar|consegue me ajudar|preciso de (?:uma )?ajuda|me ajuda)(?: por favor)?$/.test(text))return "Claro! Me conta o que você precisa. Se for sobre um cliente, pode escrever o nome que vocês usam no dia a dia.";
 return null;
}
export function notionFollowUp(prompt:string,history:Array<{role:string;metadata?:unknown}>,clientId?:string|null){
 if(!clientId||!/^e\b|^(?:agora|tambem)\b/.test(internalText(prompt)))return prompt;
 const previous=[...history].reverse().find(m=>m.role==="ASSISTANT");
 const meta=previous?.metadata as {toolEvents?:Array<{name?:string;arguments?:{client_id?:string};ok?:boolean}>}|undefined;
 return meta?.toolEvents?.some(t=>t.name==="get_client_notion_access"&&t.ok!==false&&t.arguments?.client_id===clientId)?prompt+" — consultar no Notion":prompt;
}

export function hubFollowUp(prompt:string,history:Array<{role:string;metadata?:unknown}>,clientId?:string|null){
 const text=internalText(prompt);
 if(!/\b(?:essas?|esses?|estas?|estes?|delas?|deles?|as mesmas|os mesmos)\b/.test(text)||!/\b(?:quais|liste|listar|mostre|detalhe|quem|ver)\b/.test(text))return null;
 if(/\b(?:hoje|ontem|amanha|mes|semana|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b|\d{2}\//.test(text))return null;
 const previous=[...history].reverse().find(m=>m.role==="ASSISTANT");
 const meta=previous?.metadata as {toolEvents?:Array<{name?:string;arguments?:Record<string,unknown>;ok?:boolean}>}|undefined;
 const tool=[...(meta?.toolEvents||[])].reverse().find(t=>t.name==="query_hub"&&t.ok!==false);
 const args=tool?.arguments;
 if(!args||typeof args.area!=="string"||!Object.hasOwn(HUB_AREA_MODULE,args.area))return null;
 if(args.client_id&&args.client_id!==clientId)return null;
 return {area:args.area as import("./capabilities").HubArea,clientId:typeof args.client_id==="string"?args.client_id:"",query:String(args.query||"")+" — "+prompt,searchTerm:typeof args.search_term==="string"?args.search_term:"",recordId:typeof args.record_id==="string"?args.record_id:"",status:typeof args.status==="string"?args.status:"",offset:typeof args.offset==="number"?args.offset:0,
 period:typeof args.period_start==="string"&&args.period_start&&typeof args.period_end==="string"&&args.period_end?{start:args.period_start,end:args.period_end}:undefined};
}
