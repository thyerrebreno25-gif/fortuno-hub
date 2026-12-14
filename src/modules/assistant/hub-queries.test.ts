import {beforeEach,describe,it,expect,vi} from "vitest";
const mock=vi.hoisted(()=>({permissions:vi.fn(),allowed:vi.fn(),members:vi.fn(),find:vi.fn(),group:vi.fn(),count:vi.fn(),account:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{
 organizationMember:{findMany:mock.members},operationActivity:{findMany:mock.find,groupBy:mock.group},
 serviceTicket:{findMany:mock.find,groupBy:mock.group},emailConnection:{findMany:mock.find},contaAzulConnection:{findMany:mock.find},whatsAppConnection:{findMany:mock.find},
 operationTimeEntry:{groupBy:mock.group},notice:{findMany:mock.find,count:mock.count},
}}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:mock.permissions}));
vi.mock("./auth",()=>({findAssistantClient:mock.allowed,hasOrganizationClientScope:(m:{role:string})=>["MASTER","ADMIN","MANAGER"].includes(m.role),assistantClientAccessWhere:()=>({payableResponsibleId:"u1"})}));
vi.mock("@/modules/whatsapp/account-scope",()=>({currentWhatsAppAccount:mock.account,accountMessageWhere:()=>({externalMessageId:{startsWith:"uazapi:123:"}})}));
import {queryHub} from "./hub-queries";
import type {AssistantMember} from "./auth";
const member={id:"m1",userId:"u1",organizationId:"o1",role:"OPERATOR",isTeamLeader:false,teamMemberUserIds:[],user:{id:"u1",name:"Exemplo",email:"example@example.com"}} as AssistantMember;
beforeEach(()=>{vi.resetAllMocks();mock.permissions.mockResolvedValue(new Proxy({},{get:()=>({canView:true})}));mock.allowed.mockResolvedValue({id:"c1"});mock.members.mockResolvedValue([]);mock.find.mockResolvedValue([]);mock.group.mockResolvedValue([]);mock.count.mockResolvedValue(0);mock.account.mockResolvedValue({where:{organizationId:"o1",source:"WHATSAPP_API",recipientEmail:"wa-account:a:123"},connection:{phone:"123"}});});
describe("consultas reais com escopo e limites",()=>{
 it("não consulta dados quando a área foi bloqueada",async()=>{
  mock.permissions.mockResolvedValue({OPERATIONS:{canView:false}});
  await expect(queryHub(member,{area:"tasks",clientId:"c1"})).rejects.toThrow("perfil");expect(mock.find).not.toHaveBeenCalled();
 });
 it("não consulta cliente de outra carteira",async()=>{
  mock.allowed.mockResolvedValue(null);await expect(queryHub(member,{area:"tasks",clientId:"foreign"})).rejects.toThrow("fora");
  expect(mock.find).not.toHaveBeenCalled();
 });
 it("aplica organização, responsável, impedimento e período sem sumir com o motivo",async()=>{
  mock.find.mockResolvedValue([{title:"Teste",blockedReason:"Aguardando guia"}]);mock.group.mockResolvedValue([{status:"BLOCKED",_count:45}]);
  const result=await queryHub(member,{area:"tasks",clientId:"c1",query:"Tarefas impedidas hoje",start:"2026-12-14",end:"2026-12-14"});
  expect(mock.find.mock.calls[0][0]).toMatchObject({take:30,where:{organizationId:"o1",clientId:"c1",responsibleId:{in:["u1"]},status:"BLOCKED",deletedAt:null},select:{blockedReason:true}});
  expect(result).toMatchObject({total:45,limited:true,items:[{blockedReason:"Aguardando guia"}]});
 });
 it("usa a conta WhatsApp atual e não retorna notas internas",async()=>{
  await queryHub(member,{area:"whatsapp",clientId:"c1",query:"Chamados abertos"});
  const query=mock.find.mock.calls[0][0];
  expect(query.where).toMatchObject({organizationId:"o1",source:"WHATSAPP_API",recipientEmail:"wa-account:a:123"});
  expect(query.select.messages.where).toMatchObject({direction:{in:["INBOUND","OUTBOUND"]},externalMessageId:{startsWith:"uazapi:123:"}});
 });
 it("conexões não expõem tokens e exigem administração além da permissão",async()=>{
  await expect(queryHub(member,{area:"connections"})).rejects.toThrow("administração");expect(mock.find).not.toHaveBeenCalled();
  await queryHub({...member,role:"MASTER"},{area:"connections"});
  expect(JSON.stringify(mock.find.mock.calls)).not.toMatch(/encrypted|tokenEncrypted|metadata/);
 });
 it("recusa área arbitrária e datas inválidas antes da consulta",async()=>{
  await expect(queryHub(member,{area:"SQL" as "tasks"})).rejects.toThrow("Área");
  await expect(queryHub(member,{area:"tasks",start:"bad",end:"bad"})).rejects.toThrow("Período");
  expect(mock.find).not.toHaveBeenCalled();
 });
});
