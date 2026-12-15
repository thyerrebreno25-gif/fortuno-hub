import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),clients:vi.fn(),members:vi.fn(),groups:vi.fn()}));
vi.mock("@/modules/atendimento/auth",()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission,SERVICE_CENTER_MANAGER_ROLES:new Set(["MASTER","ADMIN","MANAGER"])}));
vi.mock("@/lib/prisma",()=>({prisma:{client:{findMany:m.clients},organizationMember:{findMany:m.members},serviceTicket:{groupBy:m.groups}}}));
import {GET} from "./route";
const request=(query="")=>new Request("http://localhost/api/atendimento/analytics?from=2026-12-01&to=2026-12-15"+query);
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({organizationId:"org",role:"MASTER",userId:"u",active:true});m.permission.mockResolvedValue({canView:true,canManage:true});m.clients.mockResolvedValue([{id:"c",name:"Cliente",serviceSquad:"SQUAD_1",notionSquad:null}]);m.members.mockResolvedValue([{user:{id:"u",name:"Ana",email:"a@example.test"}}]);m.groups.mockResolvedValue([]);});
it("protege o painel de e-mails contra operador e conta inativa",async()=>{
 m.member.mockResolvedValue({organizationId:"org",role:"OPERATOR",userId:"u",active:true});expect((await GET(request())).status).toBe(403);
 m.member.mockResolvedValue({organizationId:"org",role:"MASTER",userId:"u",active:false});expect((await GET(request())).status).toBe(401);expect(m.groups).not.toHaveBeenCalled();
});
it("limita os tickets financeiros ao cliente/operador e preserva períodos distintos para recebidos e resolvidos",async()=>{
 const response=await GET(request("&clientId=c&assignedToId=u"));expect(response.status).toBe(200);
 const queries=m.groups.mock.calls.map(([q])=>q.where);
 expect(queries[0]).toMatchObject({organizationId:"org",clientId:"c",assignedToId:"u",routingArea:{in:["ACCOUNTS_PAYABLE","ACCOUNTS_RECEIVABLE"]}});
 expect(queries[0].AND.at(-1)).toHaveProperty("receivedAt");expect(queries[1].AND.at(-1).OR[0]).toHaveProperty("resolvedAt");
 expect(queries[2].AND.at(-1)).not.toHaveProperty("receivedAt");expect(queries[2].AND.at(-1).AND[0]).toHaveProperty("history.none");
 expect(response.headers.get("cache-control")).toBe("private, no-store");
});
it("recusa filtros de outras organizações e datas impossíveis",async()=>{
 expect((await GET(request("&clientId=foreign"))).status).toBe(403);
 expect((await GET(new Request("http://localhost/api/atendimento/analytics?from=2026-02-30&to=2026-03-01"))).status).toBe(400);expect(m.groups).not.toHaveBeenCalled();
});
