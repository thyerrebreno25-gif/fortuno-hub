function record(value:unknown):Record<string,unknown>{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}
/** OR só é seguro se todos os ramos restringirem o mesmo cliente. */
export function notionViewRestrictsClient(value:unknown,pageId:string,clientName:string):boolean{
 const data=record(value),and=data.and,or=data.or;
 if(Array.isArray(or))return or.length>0&&or.every(item=>notionViewRestrictsClient(item,pageId,clientName));
 if(Array.isArray(and))return and.some(item=>notionViewRestrictsClient(item,pageId,clientName));
 const relation=record(data.relation),id=(v:unknown)=>typeof v==="string"?v.replaceAll("-","").toLowerCase():"";
 if(relation.contains&&id(relation.contains)===id(pageId))return true;
 const property=String(data.property||"").toLowerCase(),text=record(data.rich_text).equals??record(data.title).equals??record(data.select).equals;
 return /cliente|empresa|razao/.test(property)&&typeof text==="string"&&text.trim().toLocaleLowerCase("pt-BR")===clientName.trim().toLocaleLowerCase("pt-BR");
}
