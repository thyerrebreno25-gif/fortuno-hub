import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({client:vi.fn(),permissions:vi.fn(),mapping:vi.fn(),token:vi.fn(),fetch:vi.fn(),audit:vi.fn()}));
vi.mock("./auth",()=>({findAssistantClient:m.client}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/lib/prisma",()=>({prisma:{clientManagement:{findFirst:m.mapping},auditLog:{create:m.audit}}}));
vi.mock("@/modules/notion/server",()=>({notionToken:m.token,notionFetch:m.fetch}));
import {getClientNotionAccess} from "./notion-access";
import type {AssistantMember} from "./auth";
const member={organizationId:"org",userId:"u",role:"OPERATOR"} as AssistantMember;
const root="22222222-2222-4222-8222-222222222222";
const page=(id:string,title:string,properties={})=>({id,object:"page",url:"https://www.notion.so/"+id,properties:{Nome:{type:"title",title:[{plain_text:title}]},...properties}});
const paragraph=(text:string)=>({id:"p",type:"paragraph",paragraph:{rich_text:[{plain_text:text}]}});
const rows=(results:unknown[],extra={})=>({results,has_more:false,...extra});
const relation=(id:string)=>({type:"relation",relation:[{id}]});
let routes:Record<string,unknown>;
beforeEach(()=>{
 vi.resetAllMocks();
 m.client.mockResolvedValue({id:"c",name:"Cliente",document:null});
 m.permissions.mockResolvedValue({NOTION:{canView:true}});
 m.mapping.mockResolvedValue({notionPageId:root});m.token.mockResolvedValue("fake-token");
 routes={["/pages/"+root]:page(root,"Cliente"),["/blocks/"+root+"/children"]:rows([paragraph("Itaú: usuário de teste")])};
 m.fetch.mockImplementation(async(_token:string,path:string)=>{const key=path.startsWith("/views?")?"/views":path.split("?")[0];if(!(key in routes))throw new Error("Rota não preparada: "+key);return routes[key];});
});
it("nega outro cliente ou perfil antes de acessar a integração",async()=>{
 m.client.mockResolvedValueOnce(null);await expect(getClientNotionAccess(member,"other","acesso")).rejects.toThrow("fora do seu acesso");expect(m.token).not.toHaveBeenCalled();
 m.permissions.mockResolvedValueOnce({NOTION:{canView:false}});await expect(getClientNotionAccess(member,"c","acesso")).rejects.toThrow("acesso ao módulo Notion");expect(m.token).not.toHaveBeenCalled();
});
it("retorna a fonte e audita apenas metadados",async()=>{
 const result=await getClientNotionAccess(member,"c","acesso Itaú");
 expect(result.sections[0].text).toContain("Itaú: usuário de teste");
 expect(JSON.stringify(m.audit.mock.calls)).not.toContain("usuário de teste");
 expect(result.sourceUrl).toContain("notion.so");
});
it("não apresenta bancos utilizados como se fossem dados de acesso",async()=>{
 routes["/pages/"+root]=page(root,"Cliente",{"Bancos Utilizados":{type:"rich_text",rich_text:[{plain_text:"Bradesco, Itaú"}]}});
 routes["/blocks/"+root+"/children"]=rows([]);
 const result=await getClientNotionAccess(member,"c","acesso Bradesco");
 expect(result.sections).toEqual([]);expect(result.notices.join(" ")).toContain("Não localizei os dados");
});
it("abre o corpo do registro bancário na lista restrita ao cliente",async()=>{
 routes["/blocks/"+root+"/children"]=rows([{id:"access",type:"child_page",child_page:{title:"Acessos & Senhas"}}]);
 routes["/pages/access"]=page("access","Acessos & Senhas");
 routes["/blocks/access/children"]=rows([{id:"db",type:"child_database",child_database:{title:"Untitled"}}]);
 routes["/databases/db"]={data_sources:[],parent:{}};
 routes["/views"]=rows([{id:"view"}]);
 routes["/views/view"]={data_source_id:"shared",filter:{property:"Cliente",relation:{contains:root}}};
 routes["/data_sources/shared/query"]=rows([page("other","Banco Bradesco",{Cliente:relation("another-client")}),page("itau","Banco Itaú",{Cliente:relation(root)}),page("bradesco","Banco Bradesco",{Cliente:relation(root)})]);
 routes["/blocks/bradesco/children"]=rows([paragraph("Agência: 0001"),paragraph("Conta: 12345"),paragraph("Usuário: exemplo")]);
 const result=await getClientNotionAccess(member,"c","acesso Bradesco");
 expect(result.sections).toEqual([expect.objectContaining({title:"Banco Bradesco",url:"https://www.notion.so/bradesco",text:expect.stringContaining("Conta: 12345")})]);
 expect(m.fetch.mock.calls.some(call=>String(call[1]).includes("/blocks/other/"))).toBe(false);
 expect(m.fetch.mock.calls.some(call=>String(call[1]).includes("/blocks/itau/"))).toBe(false);
});
it("não consulta lista vinculada sem filtro do cliente",async()=>{
 routes["/blocks/"+root+"/children"]=rows([{id:"db",type:"child_database",child_database:{title:"Acessos"}}]);
 routes["/databases/db"]={data_sources:[],parent:{}};routes["/views"]=rows([{id:"view"}]);routes["/views/view"]={data_source_id:"shared",filter:{}};
 const result=await getClientNotionAccess(member,"c","acesso");
 expect(result.notices.join(" ")).toContain("não tem restrição de cliente");
 expect(m.fetch.mock.calls.some(call=>String(call[1]).includes("/data_sources/shared/query"))).toBe(false);
});
it("recusa vínculo cujo CNPJ contradiz o cadastro",async()=>{
 m.client.mockResolvedValue({id:"c",name:"Cliente",document:"12345678000190"});
 routes["/pages/"+root]=page(root,"Cliente",{CNPJ:{type:"rich_text",rich_text:[{plain_text:"98.765.432/0001-01"}]}});
 await expect(getClientNotionAccess(member,"c","acesso Bradesco")).rejects.toThrow("CNPJ");
 expect(m.fetch.mock.calls.some(call=>String(call[1]).includes("/blocks/"))).toBe(false);
});
it("pede vínculo quando a busca automática é ambígua",async()=>{
 m.mapping.mockResolvedValueOnce(null);routes["/search"]=rows([page("a","Cliente"),page("b","Cliente")]);
 await expect(getClientNotionAccess(member,"c","acesso")).rejects.toThrow("Vincule a página correta");
});
it("pagina blocos e lê tabelas dentro de seções",async()=>{
 m.fetch.mockImplementation(async(_token:string,path:string)=>{
  if(path.startsWith("/blocks/table/"))return rows([{id:"row",type:"table_row",table_row:{cells:[[{plain_text:"Bradesco"}],[{plain_text:"Agência: 0001"}]]}}]);
  if(path.includes("/children")){if(!path.includes("start_cursor"))return rows([],{has_more:true,next_cursor:"next"});return rows([{id:"table",type:"table",has_children:true,table:{}}]);}
  return page(root,"Cliente");
 });
 const result=await getClientNotionAccess(member,"c","dados bancários Bradesco");
 expect(result.sections[0].text).toContain("Bradesco | Agência: 0001");
});
