import {beforeEach,describe,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),find:vi.fn(),update:vi.fn(),updateMany:vi.fn(),query:vi.fn(),execute:vi.fn(),transaction:vi.fn(),list:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{assistantConversation:{findFirst:m.find,update:m.update,updateMany:m.updateMany,findMany:m.list},$queryRaw:m.query,$executeRaw:m.execute,$transaction:m.transaction}}));
vi.mock("@/modules/assistant/auth",()=>({getAssistantMember:m.member,findAssistantClient:vi.fn(),listAssistantClients:vi.fn()}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:vi.fn(async()=>({}))}));
import {DELETE,PATCH,GET} from "./route";
import {GET as LIST} from "../route";
const context={params:Promise.resolve({id:"c1"})};
const request=(body:unknown)=>new Request("http://localhost/api/assistant/conversations/c1",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
beforeEach(()=>{
 vi.resetAllMocks();m.member.mockResolvedValue({organizationId:"org",userId:"owner",role:"MASTER"});
 m.find.mockResolvedValue({id:"c1",clientId:null,status:"ACTIVE",messages:[]});
 m.query.mockResolvedValue([]);m.update.mockImplementation(async ({data})=>({id:"c1",...data}));m.list.mockResolvedValue([]);
 m.transaction.mockImplementation(async cb=>cb({assistantConversation:{updateMany:m.updateMany},$executeRaw:m.execute}));
});
describe("ciclo e exclusão de histórico",()=>{
 it.each(["OPERATOR","ADMIN","CLIENT"])("nega exclusão pelo perfil %s antes de consultar conteúdo",async role=>{
  m.member.mockResolvedValue({organizationId:"org",userId:"owner",role});
  expect((await DELETE(request({}),context)).status).toBe(403);expect(m.find).not.toHaveBeenCalled();expect(m.execute).not.toHaveBeenCalled();
 });
 it("Master só exclui a conversa do seu escopo, sem apagar mensagens",async()=>{
  expect((await DELETE(request({}),context)).status).toBe(200);
  expect(m.find).toHaveBeenCalledWith(expect.objectContaining({where:{id:"c1",organizationId:"org",userId:"owner"}}));
  expect(m.updateMany).toHaveBeenCalledWith({where:{id:"c1",organizationId:"org",userId:"owner"},data:{status:"ARCHIVED"}});
  expect(m.execute.mock.calls[0][0].join("")).toContain('INSERT INTO "AssistantHistoryTrash"');
  expect(m.execute.mock.calls[0].slice(1)).toEqual(["c1","org","owner","owner"]);
 });
 it("não altera conversa inexistente ou de outro proprietário",async()=>{
  m.find.mockResolvedValue(null);expect((await DELETE(request({}),context)).status).toBe(404);expect(m.transaction).not.toHaveBeenCalled();
 });
 it("permite finalizar e reabrir sem apagar histórico",async()=>{
  expect((await PATCH(request({archive:true}),context)).status).toBe(200);
  expect(m.update).toHaveBeenLastCalledWith({where:{id:"c1"},data:{status:"ARCHIVED"}});
  await PATCH(request({status:"ACTIVE"}),context);expect(m.update).toHaveBeenLastCalledWith({where:{id:"c1"},data:{status:"ACTIVE"}});
 });
 it("oculta excluídas e nega restauração ou leitura por não Master",async()=>{
  m.query.mockResolvedValue([{conversationId:"c1"}]);m.member.mockResolvedValue({organizationId:"org",userId:"owner",role:"OPERATOR"});
  expect((await PATCH(request({restore:true}),context)).status).toBe(409);
  expect((await GET(request({}),context)).status).toBe(404);expect(m.update).not.toHaveBeenCalled();
 });
 it("restaura histórico do Master em Finalizadas",async()=>{
  m.query.mockResolvedValue([{conversationId:"c1"}]);
  expect((await PATCH(request({restore:true}),context)).status).toBe(200);
  expect(m.execute.mock.calls[0][0].join("")).toContain('DELETE FROM "AssistantHistoryTrash"');
  expect(m.update).toHaveBeenLastCalledWith({where:{id:"c1"},data:{status:"ARCHIVED"}});
 });
 it("não lista excluídas para operador; listagem normal remove IDs excluídos",async()=>{
  m.member.mockResolvedValue({organizationId:"org",userId:"owner",role:"OPERATOR"});
  expect((await LIST(new Request("http://localhost/api/assistant/conversations?status=TRASH"))).status).toBe(403);
  m.query.mockResolvedValue([{conversationId:"deleted"}]);
  await LIST(new Request("http://localhost/api/assistant/conversations"));
  expect(m.list.mock.calls[0][0].where).toEqual({organizationId:"org",userId:"owner",status:"ACTIVE",id:{notIn:["deleted"]}});
 });
});
