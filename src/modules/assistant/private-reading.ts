type RecordValue=Record<string,unknown>;
const record=(v:unknown):RecordValue=>v&&typeof v==="object"&&!Array.isArray(v)?v as RecordValue:{};
export function presentPrivateNotion(value:unknown){
 const data=record(value),client=record(data.client),sections=(Array.isArray(data.sections)?data.sections:[]).map(record);
 const notices=(Array.isArray(data.notices)?data.notices:[]).filter((v):v is string=>typeof v==="string");
 return {text:[String(client.name||"Cliente")+" — informações encontradas no Notion",...sections.map(s=>String(s.title||"Documento")+"\n"+String(s.text||"")),!sections.length?"Não encontrei os dados pedidos no conteúdo consultado.":"",...notices,"Fonte: Notion · "+String(data.queriedAt||"consulta atual")].filter(Boolean).join("\n\n"),
 links:sections.filter(s=>typeof s.url==="string").map(s=>({label:"Abrir "+String(s.title||"origem"),href:String(s.url)})).slice(0,5),
 modelResult:{status:"SHOWN_PRIVATELY",notice:"O resultado foi consultado pelo Hub e será exibido ao usuário separadamente. O conteúdo privado não foi enviado ao modelo. Não invente dados; confirme a consulta e aponte a seção abaixo.",clientName:String(client.name||"Cliente"),sectionCount:sections.length}};
}
export function privateSafeHistory<T extends {role:string;content:string;metadata?:unknown}>(history:T[]){
 return history.map(message=>{
  const events=record(message.metadata).toolEvents;
  return Array.isArray(events)&&events.some(raw=>{const e=record(raw);return e.name==="get_client_notion_access"&&e.ok!==false;})?{...message,content:"Consulta privada de acesso do cliente no Notion, exibida no Hub. O conteúdo não é reenviado à IA.",attachments:[]}:message;
 });
}
