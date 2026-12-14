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
