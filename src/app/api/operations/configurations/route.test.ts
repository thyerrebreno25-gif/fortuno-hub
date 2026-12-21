import {beforeEach,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/modules/operations/routine-client-state",()=>({routineClientSuspended:async()=>false}));
vi.mock("@/modules/operations/routine-ownership-server",()=>({inheritedOwner:m.inherited,fillMissingRoutineOwners:async()=>({transferred:0,pausedTimers:0})}));
const m=vi.hoisted(()=>({inherited:vi.fn(),member:vi.fn(),client:vi.fn(),process:vi.fn(),previous:vi.fn(),create:vi.fn(),upsert:vi.fn(),generate:vi.fn(),person:vi.fn(),detach:vi.fn(),transaction:vi.fn(),lock:vi.fn(),manager:vi.fn(),reportOwner:vi.fn(),sources:vi.fn(),ready:vi.fn()}));
vi.mock("@/modules/operations/auth",()=>({getOperationMember:m.member,canManageOperations:(role:string)=>["MASTER","ADMIN","MANAGER"].includes(role)}));
vi.mock("@/modules/operations/team-catalog",()=>({operationTeamCatalog:async()=>({options:["Elite do Fluxo","Força Tática Financeira"]})}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:m.transaction,client:{findFirst:m.client},operationProcess:{findFirst:m.process},operationClientProcess:{findMany:(args:{where:{processId?:string}})=>args.where.processId?m.previous(args):m.sources(args),create:m.create,updateMany:m.ready},organizationMember:{findFirst:m.person},operationActivity:{updateMany:m.detach}}}));
vi.mock("@/modules/operations/recurrence",()=>({generateActivitiesForConfigurationRange:m.generate}));
vi.mock("@/modules/operations/manager-owner-server",()=>({defaultClientManager:m.manager}));
vi.mock("@/modules/operations/report-routine-server",()=>({defaultReportOwner:m.reportOwner}));
import {POST} from "./route";
it("rejects routine creation for a management profile without edit permission",async()=>{m.member.mockResolvedValue({role:"MANAGER",organizationId:"org",canEdit:false});expect((await POST(request())).status).toBe(403);expect(m.create).not.toHaveBeenCalled();});
it("requires valid monthly dates and persists multiple fixed dates",async()=>{
 for(const monthDays of [[],[0],[32],[1.5],null])expect((await POST(request({recurrenceType:"MONTHLY",recurrenceData:{monthDays}}))).status).toBe(400);
 expect(m.create).not.toHaveBeenCalled();
 expect((await POST(request({recurrenceType:"MONTHLY",recurrenceData:{startDate:"2027-01-05",monthDays:[5,20]}}))).status).toBe(201);
 expect(m.create.mock.calls[0][0].data.recurrenceData.monthDays).toEqual([5,20]);
});
it('refuses a section archived between the initial lookup and the creation lock',async()=>{m.process.mockResolvedValueOnce({id:'process',defaultPriority:'MEDIUM'}).mockResolvedValueOnce(null);expect((await POST(request())).status).toBe(409);expect(m.create).not.toHaveBeenCalled();expect(m.generate).not.toHaveBeenCalled();});
const request=(patch:Record<string,unknown>={})=>new Request("https://hub.test/api/operations/configurations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:"client",processId:"process",createOnly:true,recurrenceType:"CUSTOM",recurrenceData:{startDate:"2027-01-05",weekdays:[1,3,5]},...patch})});
beforeEach(()=>{vi.resetAllMocks();m.inherited.mockResolvedValue(null);m.manager.mockResolvedValue("pedro");m.reportOwner.mockResolvedValue("auditor");m.member.mockResolvedValue({role:"MANAGER",userId:"user",organizationId:"org"});m.client.mockResolvedValue({id:"client"});m.process.mockResolvedValue({id:"process",defaultPriority:"MEDIUM"});m.previous.mockResolvedValue([]);m.sources.mockResolvedValue([]);m.ready.mockResolvedValue({count:1});m.transaction.mockImplementation(async fn=>fn({$executeRaw:m.lock,operationProcess:{findFirst:m.process},organizationMember:{findFirst:m.person},operationClientProcess:{findMany:(args:{where:{processId?:string}})=>args.where.processId?m.previous(args):m.sources(args),create:m.create}}));m.create.mockResolvedValue({id:"cfg"});m.generate.mockResolvedValue({created:39});});
it("creates a scoped routine, retains weekdays and generates exactly 90 calendar days from a future start",async()=>{const r=await POST(request());expect(r.status).toBe(201);expect(m.client.mock.calls[0][0].where).toEqual({id:"client",organizationId:"org"});expect(m.create.mock.calls[0][0].data.recurrenceData.weekdays).toEqual([1,3,5]);const args=m.generate.mock.calls[0];expect(args[1].toISOString().slice(0,10)).toBe("2027-01-05");expect((args[2].getTime()-args[1].getTime())/86400000).toBe(89);});
it("preserves an existing active routine and generates no new work for it",async()=>{m.previous.mockResolvedValue([{id:"existing",active:true,recurrenceType:"CUSTOM",recurrenceData:{startDate:"2027-01-05",weekdays:[5,1,3]}}]);const r=await POST(request());expect((await r.json()).skipped).toBe(true);expect(m.create).not.toHaveBeenCalled();expect(m.upsert).not.toHaveBeenCalled();expect(m.generate).not.toHaveBeenCalled();});
it("rejects missing or invalid custom weekdays before writes",async()=>{for(const weekdays of [[],[7],[1.5],null]){expect((await POST(request({recurrenceData:{weekdays}}))).status).toBe(400);}expect(m.create).not.toHaveBeenCalled();});
it("requires management permission and refuses a client outside the organization",async()=>{m.member.mockResolvedValueOnce({role:"OPERATOR"});expect((await POST(request())).status).toBe(403);m.client.mockResolvedValue(null);expect((await POST(request())).status).toBe(404);expect(m.create).not.toHaveBeenCalled();});
it("refuses a responsible person outside this organization",async()=>{m.person.mockResolvedValue(null);expect((await POST(request({responsibleId:"foreign"}))).status).toBe(400);expect(m.create).not.toHaveBeenCalled();});
it("suggests the reconciliation owner on creation but gives a manual yield owner priority",async()=>{
 m.process.mockResolvedValue({id:"process",name:"Lançar Rendimentos de Aplicação",defaultPriority:"MEDIUM"});m.inherited.mockResolvedValue("receipt-owner");
 expect((await POST(request())).status).toBe(201);expect(m.create.mock.lastCall![0].data.responsibleId).toBe("receipt-owner");
 m.inherited.mockClear();m.person.mockResolvedValue({userId:"yield-owner"});
 expect((await POST(request({responsibleId:"yield-owner"}))).status).toBe(201);expect(m.create.mock.lastCall![0].data.responsibleId).toBe("yield-owner");expect(m.inherited).not.toHaveBeenCalled();
});
it("does not overwrite a routine created concurrently",async()=>{m.create.mockRejectedValue({code:"P2002"});expect((await POST(request())).status).toBe(409);expect(m.upsert).not.toHaveBeenCalled();});

it("returns a resumable configuration when generation fails and resumes without overwriting settings",async()=>{m.generate.mockRejectedValueOnce(new Error("temporary"));const failed=await POST(request());expect(failed.status).toBe(503);expect((await failed.json()).configurationId).toBe("cfg");m.previous.mockResolvedValue([{id:"cfg",active:true,recurrenceType:"CUSTOM",recurrenceData:{startDate:"2027-01-05",weekdays:[1,3,5]}}]);m.create.mockClear();m.generate.mockResolvedValue({created:3});const resumed=await POST(request({resumeConfigurationId:"cfg"}));expect(resumed.status).toBe(201);expect(m.create).not.toHaveBeenCalled();expect(m.upsert).not.toHaveBeenCalled();});
it("refuses resuming a configuration from a different client or process",async()=>{m.previous.mockResolvedValue([{id:"other",active:true}]);expect((await POST(request({resumeConfigurationId:"cfg"}))).status).toBe(409);expect(m.generate).not.toHaveBeenCalled();});
it("saves the canonical selected team and refuses arbitrary free-text team names",async()=>{expect((await POST(request({team:"forca tatica financeira "}))).status).toBe(201);expect(m.create.mock.calls[0][0].data.team).toBe("Força Tática Financeira");m.create.mockClear();expect((await POST(request({team:"Outra equipe digitada"}))).status).toBe(400);expect(m.create).not.toHaveBeenCalled();});

it("creates Tuesday independently from an existing Monday routine without overwriting it",async()=>{m.previous.mockResolvedValue([{id:"monday",active:true,recurrenceType:"WEEKLY",recurrenceData:{startDate:"2027-01-05",weekdays:[1]}}]);const r=await POST(request({recurrenceType:"WEEKLY",recurrenceData:{startDate:"2027-01-05",weekdays:[2]}}));expect(r.status).toBe(201);expect(m.create).toHaveBeenCalledOnce();expect(m.create.mock.calls[0][0].data.recurrenceData.weekdays).toEqual([2]);expect(m.lock).toHaveBeenCalledTimes(2);expect(m.previous.mock.calls[0][0].where).toMatchObject({clientId:"client",processId:"process",active:true,client:{organizationId:"org"}});});
it("inherits the client's team, fixes payment agendas at high priority and always anticipates off-days",async()=>{m.client.mockResolvedValue({id:"client",notionSquad:"Elite Do Fluxo"});m.process.mockResolvedValue({id:"process",name:"Agenda de Pagamentos",defaultPriority:"LOW"});expect((await POST(request({priority:"LOW"}))).status).toBe(201);expect(m.create.mock.calls[0][0].data).toMatchObject({priority:"HIGH",team:"Elite do Fluxo",recurrenceData:{holidayBehavior:"PREVIOUS_BUSINESS_DAY"}});});
it("never enables completion emails for a reconciliation even if requested",async()=>{m.process.mockResolvedValue({id:"process",name:"Conciliação de Recebimentos",defaultPriority:"MEDIUM"});expect((await POST(request({notifyClient:true}))).status).toBe(201);expect(m.create.mock.calls[0][0].data.notifyClient).toBe(false);});
it("requires a real start date for monthly and legacy 15-day schedules before writing anything",async()=>{
 for(const recurrenceType of ["MONTHLY","DAILY"])for(const startDate of [undefined,"","2027-02-30","2027-13-01","amanhã"]){
  expect((await POST(request({recurrenceType,recurrenceData:{startDate,monthDays:[1,16],interval:15}}))).status).toBe(400);
 }
 expect(m.create).not.toHaveBeenCalled();expect(m.generate).not.toHaveBeenCalled();
});
it("retains a historical calendar anchor while generating only today forward",async()=>{
 const response=await POST(request({recurrenceType:"MONTHLY",recurrenceData:{startDate:"2026-01-01",monthDays:[1,16],interval:1}}));
 expect(response.status).toBe(201);expect(m.create.mock.calls[0][0].data.recurrenceData.startDate).toBe("2026-01-01");
 const {brazilDay}=await import("@/modules/operations/analytics");expect(m.generate.mock.calls[0][1].toISOString().slice(0,10)).toBe(brazilDay());
});
it('defaults management routines to the client manager and respects a manually chosen different responsible',async()=>{
 m.process.mockResolvedValue({id:'process',name:'Auditoria Mensal',defaultPriority:'MEDIUM'});expect((await POST(request())).status).toBe(201);expect(m.create.mock.calls[0][0].data.responsibleId).toBe('pedro');expect(m.manager).toHaveBeenCalledWith(expect.anything(),'org',{id:'client'});
 m.create.mockClear();m.manager.mockClear();m.person.mockResolvedValue({userId:'manual'});expect((await POST(request({responsibleId:'manual'}))).status).toBe(201);expect(m.create.mock.calls[0][0].data.responsibleId).toBe('manual');expect(m.manager).not.toHaveBeenCalled();
});

it('enforces cluster monthly deadlines without start or recurrence inputs and defaults to the audit owner',async()=>{
 m.process.mockResolvedValue({id:'process',name:'Envio de Relatório',defaultPriority:'MEDIUM'});m.client.mockResolvedValue({id:'client',cluster:'C'});
 for(const [cluster,day] of [['A',5],['B',6],['C',7]]){
  expect((await POST(request({recurrenceType:'WEEKLY',recurrenceData:{reportCluster:cluster,weekdays:[2],monthDays:[30],interval:15}}))).status).toBe(201);
  expect(m.create.mock.lastCall![0].data).toMatchObject({responsibleId:'auditor',recurrenceType:'MONTHLY',recurrenceData:{reportCluster:cluster,monthDays:[day],interval:1,holidayBehavior:'NEXT_BUSINESS_DAY'}});
 }
 expect(m.manager).not.toHaveBeenCalled();m.person.mockResolvedValue({userId:'manual'});
 expect((await POST(request({responsibleId:'manual',recurrenceData:{reportCluster:'A'}}))).status).toBe(201);expect(m.create.mock.lastCall![0].data.responsibleId).toBe('manual');
 m.create.mockClear();expect((await POST(request({recurrenceData:{reportCluster:'D'}}))).status).toBe(400);expect(m.create).not.toHaveBeenCalled();
});
it('does not create another report routine when an active legacy schedule already exists',async()=>{
 m.process.mockResolvedValue({id:'process',name:'Envio de Relatório'});m.client.mockResolvedValue({id:'client',cluster:'A'});m.previous.mockResolvedValue([{id:'old',recurrenceType:'WEEKLY',recurrenceData:{weekdays:[3]}}]);
 expect((await POST(request())).status).toBe(409);expect(m.create).not.toHaveBeenCalled();
});

it('activates standardized routines without owner, frequency, or date fields and rejects tampered cadence',async()=>{
 m.person.mockResolvedValue({userId:'receipt-owner'});
 m.sources.mockResolvedValue([{clientId:'client',responsibleId:'receipt-owner',process:{name:'Conciliação de Recebimentos'}},{clientId:'client',responsibleId:'report-owner',process:{name:'Envio de Relatório'}},{clientId:'client',responsibleId:'payment-owner',process:{name:'Agenda de Pagamentos'},recurrenceType:'WEEKLY',recurrenceData:{startDate:'2026-12-01',weekdays:[1,3]}}]);
 for(const [name,owner,monthDays] of [['Envio Info. Contabilidade','report-owner',[10]],['Importar Meios de Recebimento','receipt-owner',[1,16]]] as const){
  m.process.mockResolvedValue({id:'process',name,defaultPriority:'MEDIUM'});
  expect((await POST(request({recurrenceType:undefined,recurrenceData:undefined}))).status).toBe(201);
  expect(m.create.mock.lastCall![0].data).toMatchObject({responsibleId:owner,recurrenceType:'MONTHLY',recurrenceData:{monthDays,interval:1}});
  expect((await POST(request({recurrenceType:'WEEKLY',recurrenceData:{weekdays:[6],monthDays:[30],interval:20}}))).status).toBe(201);
  expect(m.create.mock.lastCall![0].data.recurrenceData.monthDays).toEqual(monthDays);
 }
 m.process.mockResolvedValue({id:'process',name:'Lançamento de Recebimento'});
 expect((await POST(request({recurrenceType:undefined,recurrenceData:undefined}))).status).toBe(201);
 expect(m.create.mock.lastCall![0].data).toMatchObject({responsibleId:'receipt-owner',recurrenceType:'DAILY',recurrenceData:{standardPolicy:'RECEIPT_PAYMENT_WINDOWS_V1',paymentWindows:[{recurrenceType:'WEEKLY',recurrenceData:{startDate:'2026-12-01',weekdays:[1,3]}}]}});
 expect(m.manager).not.toHaveBeenCalled();
});
it('requires configured dependencies and preserves existing routines and explicit overrides on retries',async()=>{
 m.process.mockResolvedValue({id:'process',name:'Envio Info. Contabilidade'});
 expect((await POST(request({recurrenceType:undefined,recurrenceData:undefined}))).status).toBe(409);expect(m.create).not.toHaveBeenCalled();
 m.person.mockResolvedValue({userId:'manual'});m.sources.mockResolvedValue([{clientId:'client',responsibleId:'report-owner',process:{name:'Envio de Relatório'}}]);
 expect((await POST(request({responsibleId:'manual'}))).status).toBe(201);expect(m.create.mock.lastCall![0].data.responsibleId).toBe('manual');
 m.previous.mockResolvedValue([{id:'legacy',responsibleId:'manual',recurrenceType:'WEEKLY',recurrenceData:{weekdays:[2]}}]);m.create.mockClear();
 expect((await POST(request())).status).toBe(200);expect(m.create).not.toHaveBeenCalled();
});
