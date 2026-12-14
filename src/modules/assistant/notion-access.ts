import {notionViewRestrictsClient} from "./notion-scope";
import { prisma } from "@/lib/prisma";
import { getRolePermissions } from "@/modules/permissions/permissions";
import { notionFetch, notionToken } from "@/modules/notion/server";
import { list, notionItem, notionBlock, object, string } from "@/modules/notion/model";
import { findAssistantClient, type AssistantMember } from "./auth";
import { internalText } from "./internal-plan";
import {focusedNotionText,notionAccessQuery,notionSectionPriority,requestedNotionBank} from "./notion-query";

const sameId=(a:string,b:string)=>a.replaceAll("-","").toLowerCase()===b.replaceAll("-","").toLowerCase();
export async function getClientNotionAccess(member: AssistantMember, clientId: string, query: string) {
 const client=await findAssistantClient(member,clientId);
 if(!client)throw new Error("Cliente não encontrado ou fora do seu acesso.");
 const permissions=await getRolePermissions(member.organizationId,member.role);
 if(member.role==="CLIENT"||!permissions.NOTION.canView)throw new Error("Seu perfil precisa de acesso ao módulo Notion para consultar os acessos do cliente.");
 const token=await notionToken(member.organizationId);
 const mapping=await prisma.clientManagement.findFirst({where:{clientId,organizationId:member.organizationId},select:{notionPageId:true}});
 let pageId=mapping?.notionPageId;
 const deadline=Date.now()+45000,notices:string[]=[];
 let calls=0;
 const cache=new Map<string,Record<string,unknown>>();
 const read=async(path:string,body?:unknown)=>{
  if(Date.now()>deadline||calls>=45)throw new Error("Consulta parcial: há documentos que não consegui abrir dentro do limite. Consulte a origem ou refine o pedido.");
  if(!body&&cache.has(path))return cache.get(path)!;
  if(calls++)await new Promise(resolve=>setTimeout(resolve,350));
  const data=await notionFetch(token,path,body);if(!body)cache.set(path,data);return data;
 };
 if(!pageId){
  const found=await read("/search",{query:client.name,filter:{property:"object",value:"page"},page_size:100});
  const matches=list(found.results).filter(raw=>{const item=object(raw);return !item.archived&&!item.in_trash&&internalText(notionItem(raw).title)===internalText(client.name);});
  if(found.has_more||matches.length!==1)throw new Error("Vincule a página correta deste cliente em Gestão > Página do cliente no Notion. Não foi localizada uma única página com o nome exato.");
  pageId=string(object(matches[0]).id);
 }
 const rootId=pageId,rootRaw=await read("/pages/"+rootId),root=notionItem(rootRaw);
 const doc=client.document?.replace(/\D/g,"");
 const rootDocs=Object.entries(root.properties).filter(([key])=>/cnpj|cpf|documento/.test(internalText(key))).map(([,v])=>v.replace(/\D/g,"")).filter(v=>v.length===14);
 if(doc?.length===14&&rootDocs.length&&!rootDocs.includes(doc))throw new Error("O CNPJ da página vinculada no Notion não corresponde a este cliente. Confira o vínculo antes de consultar os dados.");
 const sections:Array<{title:string;url:string;text:string}>=[];
 const visited=new Set<string>();
 const bank=requestedNotionBank(query),focused=notionAccessQuery(query);
 const pageUrl=(id:string)=>"https://www.notion.so/"+id.replaceAll("-","");
 type Block=ReturnType<typeof notionBlock>;
 const blocksFor=async(id:string,depth=0):Promise<Block[]>=>{
  if(depth>6){notices.push("Há seções aninhadas que não foram consultadas.");return [];}
  const result:Block[]=[];let cursor="";
  do{
   const page=await read("/blocks/"+id+"/children?"+new URLSearchParams({page_size:"50",...(cursor?{start_cursor:cursor}:{})}));
   for(const raw of list(page.results)){
    const block=notionBlock(raw);result.push(block);
    if(block.hasChildren&&!["child_page","child_database","link_to_page"].includes(block.type))result.push(...await blocksFor(block.id,depth+1));
   }
   cursor=page.has_more?string(page.next_cursor):"";
  }while(cursor);
  return result;
 };
 const belongs=(raw:unknown)=>{
  const relations=Object.entries(object(object(raw).properties)).filter(([key,value])=>/cliente|empresa/.test(internalText(key))&&object(value).type==="relation");
  return relations.every(([,value])=>{const prop=object(value),ids=list(prop.relation).map(v=>string(object(v).id));return !prop.has_more&&(!ids.length||ids.some(id=>sameId(id,rootId)));});
 };
 const walk=async(id:string,title:string,url:string,depth:number,trustedRaw?:Record<string,unknown>)=>{
  if(visited.has(id))return;
  if(depth>5||visited.size>=12){notices.push("Há documentos adicionais que não foram consultados.");return;}
  visited.add(id);
  const page=trustedRaw||await read("/pages/"+id),item=notionItem(page);
  if(page.archived||page.in_trash||!belongs(page))return;
  const blocks=await blocksFor(id);
  const text=focusedNotionText(title,item.properties,blocks,query);
  if(text)sections.push({title,url:item.url||url,text});
  if(!focused&&!bank&&depth===0)return;
  // Access pages and bank records precede unrelated operational material.
  const children=blocks.filter(b=>["child_page","child_database","link_to_page"].includes(b.type))
   .sort((a,b)=>notionSectionPriority(b.text,query)-notionSectionPriority(a.text,query));
  for(const block of children){
   if(bank&&sections.some(s=>new RegExp("\\b"+bank+"\\b").test(internalText(s.title))&&s.text.trim()))break;
   if(focused&&block.text&&!/^(?:untitled|sem titulo)$/i.test(internalText(block.text))&&notionSectionPriority(block.text,query)===0)continue;
   if(block.type==="child_page")await walk(block.id,block.text||"Documento do cliente",pageUrl(block.id),depth+1);
   else if(block.type==="link_to_page"&&block.targetKind==="page"&&block.targetId){
    const linked=await read("/pages/"+block.targetId),parent=object(linked.parent);
    const related=Object.entries(object(linked.properties)).some(([key,value])=>/cliente|empresa/.test(internalText(key))&&list(object(value).relation).some(v=>sameId(string(object(v).id),rootId)));
    if(sameId(string(parent.page_id),id)||related&&belongs(linked))await walk(block.targetId,notionItem(linked).title,pageUrl(block.targetId),depth+1,linked);
    else notices.push("Um documento vinculado não pôde ser confirmado como pertencente a este cliente.");
   }else if(block.type==="child_database")await database(block.id,block.text,url,id,depth);
  }
 };
 const collect=async(sourceId:string,constraints:unknown[],title:string,url:string,depth:number)=>{
  let cursor="",count=0;const rows:Record<string,unknown>[]=[];
  do{
   const data=await read("/data_sources/"+sourceId+"/query",{page_size:50,...(constraints.length?{filter:{and:constraints}}:{}),...(cursor?{start_cursor:cursor}:{})});
   rows.push(...list(data.results).map(object).filter(raw=>!raw.archived&&!raw.in_trash&&belongs(raw)));
   count+=list(data.results).length;cursor=data.has_more?string(data.next_cursor):"";
   if(count>=200&&cursor){notices.push("A lista "+title+" possui mais registros não consultados.");break;}
  }while(cursor);
  rows.sort((a,b)=>notionSectionPriority(notionItem(b).title,query)-notionSectionPriority(notionItem(a).title,query));
  const direct=bank?rows.filter(row=>requestedNotionBank(notionItem(row).title)===bank):[];
  for(const row of direct.length?direct:rows){
   const item=notionItem(row);
   if(focused&&notionSectionPriority(item.title,query)===0)continue;
   if(bank&&requestedNotionBank(item.title)&&requestedNotionBank(item.title)!==bank)continue;
   await walk(item.id,item.title,item.url||url,depth+1,row);
  }
 };
 const database=async(id:string,title:string,url:string,parentId:string,depth:number)=>{
  const db=await read("/databases/"+id),sources=list(db.data_sources),parent=object(db.parent);
  if(sources.length&&sameId(string(parent.page_id),parentId)){
   for(const source of sources.slice(0,2))await collect(string(object(source).id),[],title,url,depth);
   return;
  }
  const views=await read("/views?"+new URLSearchParams({database_id:id,page_size:"5"}));
  for(const raw of list(views.results).slice(0,3)){
   const view=await read("/views/"+string(object(raw).id));
   const constraints=[view.filter,...Object.entries(object(view.quick_filters)).filter(([,v])=>Object.keys(object(v)).length).map(([property,condition])=>({property,...object(condition)}))].filter(c=>Object.keys(object(c)).length);
   if(constraints.length&&notionViewRestrictsClient({and:constraints},rootId,client.name))await collect(string(view.data_source_id),constraints,string(view.name)||title,url,depth);
   else notices.push("A lista "+title+" não tem restrição de cliente salva; consulte a origem.");
  }
 };
 try{await walk(rootId,root.title,root.url||pageUrl(rootId),0,rootRaw);}catch(error){notices.push(error instanceof Error?error.message:"Consulta parcial.");}
 let remaining=16000;
 const bounded=sections.map(section=>{const text=section.text.slice(0,Math.max(0,remaining));remaining-=text.length;if(text.length<section.text.length)notices.push("Parte do conteúdo foi limitada; abra a origem para os detalhes completos.");return {...section,text};}).filter(s=>s.text);
 if(bank&&!bounded.length)notices.push("Não localizei os dados de "+bank+" nos documentos que consegui consultar. Isso não confirma que eles não existam no Notion.");
 await prisma.auditLog.create({data:{userId:member.userId,action:"ASSISTANT_NOTION_ACCESS_READ",entity:"Client",entityId:client.id,afterData:{pageId:rootId,sectionCount:bounded.length,partial:notices.length>0}}});
 return {client,queriedAt:new Date().toISOString(),sections:bounded,notices:[...new Set(notices)],sourceUrl:root.url||pageUrl(rootId)};
}
