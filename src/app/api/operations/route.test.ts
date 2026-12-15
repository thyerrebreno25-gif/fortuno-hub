import {CLIENT_GROUPS} from "@/modules/clients/groups";
vi.mock("@/modules/operations/routine-client-state",()=>({routineClientStates:async()=>[]}));
vi.mock("server-only",()=>({}));
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ member: vi.fn(), activities: vi.fn(), clients: vi.fn(), processes: vi.fn(), members: vi.fn(), configurations: vi.fn(), count: vi.fn(),manager:vi.fn(),reportOwner:vi.fn(),create:vi.fn(),findClient:vi.fn(),findProcess:vi.fn(),findPerson:vi.fn(),event:vi.fn() }));
vi.mock("@/modules/operations/auth", () => ({ getOperationMember: m.member }));
vi.mock("@/modules/operations/team-catalog", () => ({ operationTeamCatalog: async () => ({ values: ["Força Tatica Financeira", "Força Tatitca Financeira", "Elite Do Fluxo"], options: ["Elite do Fluxo", "Força Tática Financeira"] }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { operationActivity: { findMany: m.activities, count: m.count,create:m.create }, client: { findMany: m.clients,findFirst:m.findClient }, operationProcess: { findMany: m.processes,findFirst:m.findProcess }, organizationMember: { findMany: m.members,findFirst:m.findPerson }, operationClientProcess: { findMany: m.configurations } } }));
vi.mock("@/modules/operations/manager-owner-server",()=>({defaultClientManager:m.manager,managerClientFields:{id:true,active:true,notionSquad:true,serviceSquad:true,operationLeaderId:true,payableResponsibleId:true,receivableResponsibleId:true,generalResponsibleId:true}}));
vi.mock("@/modules/operations/activity",()=>({activityInclude:{},createEvent:m.event}));
vi.mock("@/modules/operations/report-routine-server",()=>({defaultReportOwner:m.reportOwner}));
import { GET,POST } from "./route";
beforeEach(() => {
  vi.resetAllMocks();m.manager.mockResolvedValue("pedro");m.findClient.mockResolvedValue({id:"client",operationLeaderId:"pedro",notionSquad:"Equipe 1",cluster:"A"});m.findProcess.mockResolvedValue({id:"process",name:"Auditoria Mensal",department:"Financeiro",defaultPriority:"MEDIUM",subjectToFine:false,checklistTemplates:[]});m.create.mockResolvedValue({id:"activity"});m.findPerson.mockResolvedValue({userId:"manual"}); m.member.mockResolvedValue({ userId: "u", organizationId: "org", role: "MASTER", canEdit: true,user:{name:"Master",email:"master@test"} });
  m.activities.mockResolvedValue([{ id: "a", team: "Força Tatitca Financeira" }]); m.configurations.mockResolvedValue([{ id: "r", team: "Elite Do Fluxo" }]); m.clients.mockResolvedValue([]); m.processes.mockResolvedValue([]); m.members.mockResolvedValue([]); m.count.mockResolvedValue(0);
});
it("filters all historical spellings and returns canonical labels with a standard selection", async () => {
  const response = await GET(new Request("https://hub.test/api/operations?team=" + encodeURIComponent("Força Tática Financeira")));
  const body = await response.json();
  expect(body.teams).toEqual(["Elite do Fluxo", "Força Tática Financeira"]);
  expect(body.activities[0].team).toBe("Força Tática Financeira"); expect(body.configurations[0].team).toBe("Elite do Fluxo");
  expect(m.activities.mock.calls[0][0].where).toMatchObject({ organizationId: "org", deletedAt: null, AND: [{OR:expect.arrayContaining([{team:{in:["Força Tática Financeira", "Força Tatica Financeira", "Força Tatitca Financeira"]}}])}] });
});
it("keeps operator assignment and organization boundaries while making standard teams selectable", async () => {
  m.member.mockResolvedValue({ userId: "u", organizationId: "org", role: "OPERATOR", canEdit: true });
  const body = await (await GET(new Request("https://hub.test/api/operations?responsibleId=someone-else"))).json();
  expect(m.activities.mock.calls[0][0].where).toMatchObject({ responsibleId: "u", organizationId: "org", deletedAt: null });
  expect(body.configurations).toEqual([]); expect(body.teams).toHaveLength(2);
  expect(body.routineClients).toEqual([]);expect(m.clients).toHaveBeenCalledTimes(1);
  expect(m.configurations).not.toHaveBeenCalled();
});
it("includes every registered client for the routines matrix without changing activity client selection",async()=>{m.clients.mockResolvedValueOnce([{id:"active",active:true}]).mockResolvedValueOnce([{id:"active",active:true},{id:"inactive",active:false}]);const body=await(await GET(new Request("https://hub.test/api/operations"))).json();expect(body.clients).toHaveLength(1);expect(body.routineClients).toHaveLength(2);expect(m.clients.mock.calls[1][0].where).toEqual({organizationId:"org"});expect(m.clients.mock.calls[0][0].where).toEqual({organizationId:"org",active:true});});
it('exposes the client manager as the editable routine default while prioritizing the client registration',async()=>{
 m.clients.mockResolvedValueOnce([]).mockResolvedValueOnce([{id:'client',name:'Cliente',operationLeaderId:'bruna',notionSquad:'Equipe 1',payableResponsibleId:'operator'}]);m.members.mockResolvedValue([{id:'m1',userId:'bruna',role:'MANAGER',user:{id:'bruna',name:'Bruna'}},{id:'m2',userId:'pedro',role:'MANAGER',user:{id:'pedro',name:'Pedro'}},{id:'op',userId:'operator',role:'OPERATOR',teamLeaderId:'m2',user:{id:'operator',name:'Operador'}}]);const body=await(await GET(new Request('https://hub.test/api/operations'))).json();expect(body.routineClients[0]).toMatchObject({team:'Força Tática Financeira',managerId:'bruna'});
});
const create=(responsibleId?:string)=>POST(new Request('https://hub.test/api/operations',{method:'POST',body:JSON.stringify({clientId:'client',processId:'process',responsibleId})}));
it('defaults a standalone management activity to the client manager and its canonical team',async()=>{expect((await create()).status).toBe(201);expect(m.create.mock.calls[0][0].data).toMatchObject({responsibleId:'pedro',team:'Força Tática Financeira'});expect(m.manager).toHaveBeenCalledWith(expect.anything(),'org',expect.objectContaining({id:'client'}));});
it('preserves a manually selected member on standalone management tasks',async()=>{expect((await create('manual')).status).toBe(201);expect(m.create.mock.calls[0][0].data.responsibleId).toBe('manual');expect(m.manager).not.toHaveBeenCalled();expect(m.findPerson.mock.calls[0][0].where).toMatchObject({organizationId:'org',userId:'manual',role:{not:'CLIENT'}});});
it('does not let read-only profiles create tasks or accept a responsible outside the organization',async()=>{m.member.mockResolvedValueOnce({role:'MASTER',canEdit:false});expect((await create()).status).toBe(403);m.findPerson.mockResolvedValueOnce(null);expect((await create('foreign')).status).toBe(400);expect(m.create).not.toHaveBeenCalled();});

it('defaults an individual report task to its auditor and preserves an explicit owner',async()=>{
 const process=await m.findProcess();m.findProcess.mockResolvedValue({...process,name:'Envio de Relatório'});m.reportOwner.mockResolvedValue('auditor');
 const request=(responsibleId?:string)=>new Request('https://hub.test/api/operations',{method:'POST',body:JSON.stringify({clientId:'client',processId:'process',responsibleId})});
 expect((await POST(request())).status).toBe(201);expect(m.create.mock.lastCall![0].data.responsibleId).toBe('auditor');expect(m.manager).not.toHaveBeenCalled();
 expect((await POST(request('manual'))).status).toBe(201);expect(m.create.mock.lastCall![0].data.responsibleId).toBe('manual');
});

it('combines selected activity statuses with OR while preserving the operator and tenant scope',async()=>{m.member.mockResolvedValue({userId:'u',organizationId:'org',role:'OPERATOR'});await GET(new Request('https://hub.test/api/operations?status=OPEN,PAUSED&status=BLOCKED&responsibleId=other'));expect(m.activities.mock.calls[0][0].where).toMatchObject({organizationId:'org',responsibleId:'u',deletedAt:null,status:{in:['OPEN','PAUSED','BLOCKED']}});});
it('intersects multiple statuses with pending previous activities and rejects invalid statuses',async()=>{await GET(new Request('https://hub.test/api/operations?pendingPrevious=1&status=PAUSED,COMPLETED'));expect(m.activities.mock.calls[0][0].where.status).toEqual({in:['PAUSED']});m.activities.mockClear();expect((await GET(new Request('https://hub.test/api/operations?status=OTHER'))).status).toBe(400);expect(m.activities).not.toHaveBeenCalled();});

it("combines alternatives within each filter and intersects dimensions without widening tenant scope",async()=>{
 const query=new URLSearchParams();for(const [key,values] of Object.entries({clientId:["c1","c2"],responsibleId:["u1","u2"],processId:["p1","p2"],team:["Elite do Fluxo","Força Tática Financeira"],priority:["HIGH","CRITICAL"],cluster:["A","B"],status:["OPEN","PAUSED"]}))for(const value of values)query.append(key,value);
 expect((await GET(new Request("https://hub.test/api/operations?"+query))).status).toBe(200);
 const where=m.activities.mock.calls[0][0].where;expect(where).toMatchObject({organizationId:"org",deletedAt:null,clientId:{in:["c1","c2"]},responsibleId:{in:["u1","u2"]},processId:{in:["p1","p2"]},priority:{in:["HIGH","CRITICAL"]},clientCluster:{in:["A","B"]},status:{in:["OPEN","PAUSED"]}});
 expect(where.AND[0].OR).toHaveLength(2);expect(where.AND[0].OR[0].OR[0].team.in).toContain("Elite do Fluxo");expect(where.AND[0].OR[1].OR[0].team.in).toContain("Força Tatitca Financeira");
 expect(m.count.mock.calls[0][0].where).toMatchObject({organizationId:"org",responsibleId:{in:["u1","u2"]}});
});
it("keeps operators restricted to themselves with multiple requested collaborators",async()=>{
 m.member.mockResolvedValue({userId:"u",organizationId:"org",role:"OPERATOR",canEdit:true});await GET(new Request("https://hub.test/api/operations?responsibleId=other&responsibleId=u"));
 expect(m.activities.mock.calls[0][0].where.responsibleId).toBe("u");expect(m.count.mock.calls[0][0].where.responsibleId).toBe("u");
});
it("rejects invalid priority and cluster combinations without querying activities",async()=>{
 expect((await GET(new Request("https://hub.test/api/operations?priority=HIGH&priority=OTHER"))).status).toBe(400);
 expect((await GET(new Request("https://hub.test/api/operations?cluster=A&cluster=OTHER"))).status).toBe(400);expect(m.activities).not.toHaveBeenCalled();
});

it("intersects multiple squads with overdue dates and selected pending statuses",async()=>{const q=new URLSearchParams("pendingPrevious=1&status=COMPLETED&status=PAUSED");q.append("team","Elite do Fluxo");q.append("team","Força Tática Financeira");await GET(new Request("https://hub.test/api/operations?"+q));const where=m.activities.mock.calls[0][0].where;expect(where.status).toEqual({in:["PAUSED"]});expect(where.OR[0].scheduledDate.lt).toBeInstanceOf(Date);expect(where.AND[0].OR).toHaveLength(2);expect(where.organizationId).toBe("org");});

it("filtra as cinco empresas sem repetir IDs e mantém a responsabilidade do operador",async()=>{
 const group=CLIENT_GROUPS[0];m.member.mockResolvedValue({organizationId:"org",userId:"u",role:"OPERATOR",canEdit:true});
 const response=await GET(new Request("https://hub.test/api/operations?clientId="+group.id+"&clientId="+group.clientIds[0]+"&responsibleId=other"));
 expect(response.status).toBe(200);expect(m.activities.mock.calls[0][0].where).toMatchObject({organizationId:"org",responsibleId:"u",clientId:{in:[...group.clientIds]}});
 expect(m.create).not.toHaveBeenCalled();
});
