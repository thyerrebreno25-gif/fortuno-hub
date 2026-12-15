import {CLIENT_GROUPS} from "@/modules/clients/groups";
vi.mock("server-only",()=>({}));
import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({permissions:vi.fn(),clients:vi.fn(),members:vi.fn(),entries:vi.fn(),onboardingEntries:vi.fn(),activities:vi.fn(),sessions:vi.fn(),tickets:vi.fn(),messages:vi.fn(),imports:vi.fn(),onboardings:vi.fn(),audits:vi.fn(),adhoc:vi.fn()}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/modules/operations/ad-hoc-server",()=>({adHocEntries:m.adhoc}));
vi.mock("@/lib/prisma",()=>({prisma:{client:{findMany:m.clients},organizationMember:{findMany:m.members},operationTimeEntry:{findMany:m.entries},onboardingTimeEntry:{findMany:m.onboardingEntries},operationActivity:{findMany:m.activities},$queryRaw:m.sessions,serviceTicket:{findMany:m.tickets},serviceMessage:{groupBy:m.messages},importJob:{groupBy:m.imports},onboarding:{groupBy:m.onboardings},audit:{findMany:m.audits}}}));
import {clientDemandReport} from "./client-demand-server";
import type {AssistantMember} from "@/modules/assistant/auth";
const member={organizationId:"org",userId:"u",role:"MASTER"} as AssistantMember,filters={from:"2026-12-01",to:"2026-12-15"};
const permissions=(data=false)=>Object.fromEntries(["REPORTS","CLIENTS","OPERATIONS","WHATSAPP","SERVICE_CENTER","ONBOARDING","IMPORTS","AUDIT"].map(key=>[key,{canView:["REPORTS","CLIENTS"].includes(key)||data,canExport:true}]));
beforeEach(()=>{vi.resetAllMocks();m.permissions.mockResolvedValue(permissions());m.clients.mockResolvedValue([{id:"c",name:"Cliente",active:true,notionSquad:null,serviceSquad:null}]);m.members.mockResolvedValue([{user:{id:"u",name:"Ana",email:"ana@example.test"}}]);for(const key of ["entries","onboardingEntries","activities","sessions","tickets","messages","imports","onboardings","audits","adhoc"] as const)m[key].mockResolvedValue([]);});
it("nega visão de diretoria sem perfil e permissões antes de consultar clientes",async()=>{
 await expect(clientDemandReport({...member,role:"OPERATOR"},filters)).rejects.toMatchObject({status:403});expect(m.clients).not.toHaveBeenCalled();
 m.permissions.mockResolvedValue({...permissions(),CLIENTS:{canView:false}});await expect(clientDemandReport(member,filters)).rejects.toMatchObject({status:403});
});
it("mantém clientes sem registros e não consulta fontes sem permissão",async()=>{
 const result=await clientDemandReport(member,filters);expect(result.clients).toHaveLength(1);expect(result.clients[0].totalSeconds).toBe(0);expect(result.access.operations).toBe(false);expect(m.entries).not.toHaveBeenCalled();expect(m.tickets).not.toHaveBeenCalled();
 expect(m.clients.mock.calls[0][0].where.organizationId).toBe("org");
});
it("recusa filtros de cliente e operador de outra organização",async()=>{
 await expect(clientDemandReport(member,{...filters,clientId:"foreign"})).rejects.toMatchObject({status:403});
 await expect(clientDemandReport(member,{...filters,operatorId:"foreign"})).rejects.toMatchObject({status:403});expect(m.entries).not.toHaveBeenCalled();
});
it("usa o mesmo escopo de organização e período em rotinas, avulsas, atendimento e onboarding",async()=>{
 m.permissions.mockResolvedValue(permissions(true));await clientDemandReport(member,filters);
 expect(m.entries.mock.calls[0][0].where.activity).toMatchObject({organizationId:"org",deletedAt:null,clientId:{in:["c"]}});
 expect(m.onboardingEntries.mock.calls[0][0].where.task.onboarding).toMatchObject({organizationId:"org",clientId:{in:["c"]}});
 expect(m.tickets.mock.calls[0][0].where).toMatchObject({organizationId:"org",mergedIntoId:null,isSpam:false});
 expect(m.adhoc).toHaveBeenCalledWith("org","2026-12-01","2026-12-15",expect.any(Date),undefined);
});

it("o filtro de grupo inclui somente unidades existentes no catálogo da organização",async()=>{
 const group=CLIENT_GROUPS[0];m.clients.mockResolvedValue(group.clientIds.slice(0,2).map((id,i)=>({id,name:"Unidade "+i,active:true,notionSquad:null,serviceSquad:null})));m.permissions.mockResolvedValue(permissions(true));
 const result=await clientDemandReport(member,{...filters,clientId:group.id});
 expect(result.clients).toHaveLength(1);expect(result.clients[0].units).toHaveLength(2);
 expect(m.entries.mock.calls[0][0].where.activity.clientId.in).toEqual(group.clientIds.slice(0,2));
 expect(result.options.clients).toEqual([{value:group.id,label:group.name}]);
});
