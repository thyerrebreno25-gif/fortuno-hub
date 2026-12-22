import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permissions:vi.fn(),audit:vi.fn(),query:vi.fn(),lock:vi.fn(),update:vi.fn(),interaction:vi.fn(),summary:vi.fn()}));
vi.mock("@/lib/prisma",()=>{const tx={audit:{findFirst:m.audit,update:m.summary},auditFinding:{update:m.update},auditInteraction:{create:m.interaction},$queryRaw:m.query};return {prisma:{$transaction:async(fn:(db:unknown)=>Promise<unknown>)=>fn(tx)}};});
vi.mock("@/modules/audit/auth",()=>({getAuditMember:m.member,canSuperviseAudit:(r:string)=>["MASTER","MANAGER"].includes(r),isAuditAdministrator:(r:string)=>r==="MASTER"}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/modules/audit/server/workflow",async original=>({...await original<object>(),lockAudit:m.lock}));
import {POST} from "./route";
const call=()=>POST(new Request("https://hub.test/api/audit/a/recheck-recurring",{method:"POST"}),{params:Promise.resolve({id:"a"})});
const row=(month:string,description="Curso Formação",status="PAGO")=>({id:month,ref:month,period:month==="12"?"CURRENT":"HISTORY",flow:"PAYABLE",description,counterparty:"ESCOLA",categories:["Treinamento"],costCenters:[],dueDate:`2026-${month}-10`,paymentDate:`2026-${month}-10`,competenceDate:"2026-04-10",status,total:1000,paid:1000,outstanding:0});
const finding={id:"f",source:"AUTOMATIC",ruleCode:"CA_MISSING_RECURRING",status:"IDENTIFIED",flow:"PAYABLE",subject:"ESCOLA",competence:"2026-12",title:"Ausente",description:"Não localizado",evidence:[]};
beforeEach(()=>{
 vi.resetAllMocks();m.member.mockResolvedValue({organizationId:"org",userId:"u",role:"MASTER"});m.permissions.mockResolvedValue({AUDIT:{canView:true,canEdit:true}});
 m.audit.mockResolvedValue({id:"a",clientId:"client",status:"ANALYZED",periodStart:new Date("2026-12-01T12:00Z"),periodEnd:new Date("2026-12-15T12:00Z"),findings:[finding],summary:{source:"CONTA_AZUL_API",batch:{aiComplete:true}}});
 m.query.mockResolvedValue([{reading:{clientId:"client",verified:true,basis:"vencimento",start:"2026-12-01",end:"2026-12-15",readAt:"2026-12-21T22:00:00Z",history:{start:"2026-09-01",end:"2026-11-30"},rows:[...['09','10','11'].map(month=>row(month)),row('12',"Curso Formação (Tem saldo para sair no INTER) - 07.12")]}}]);
});
it("dismisses the contradictory absence using the full saved paid record, preserving the previous evidence in history",async()=>{
 const response=await call();expect(response.status).toBe(200);expect(await response.json()).toMatchObject({dismissed:1,updated:0});
 expect(m.update).toHaveBeenCalledWith({where:{id:"f"},data:{status:"DISMISSED"}});
 expect(m.interaction.mock.calls[0][0].data).toMatchObject({action:"RECHECK_RECURRING",metadata:{previousTitle:"Ausente",sourceReadAt:"2026-12-21T22:00:00Z"}});
 expect(m.audit.mock.calls[0][0].include.findings.where).toMatchObject({source:"AUTOMATIC",status:"IDENTIFIED",operatorId:null});
});
it("keeps genuinely unmatched obligations for review instead of marking them paid",async()=>{
 m.query.mockResolvedValue([{reading:{clientId:"client",verified:true,basis:"vencimento",start:"2026-12-01",end:"2026-12-15",readAt:"2026-12-21T22:00:00Z",history:{start:"2026-09-01",end:"2026-11-30"},rows:['09','10','11'].map(month=>row(month))}}]);
 expect(await (await call()).json()).toMatchObject({dismissed:0,updated:1});expect(m.update.mock.calls[0][0].data.description).toContain("não comprova falta de pagamento");
});
it("rejects foreign, incomplete or mismatched snapshots without changing findings",async()=>{
 for(const reading of [{verified:false},{verified:true,basis:"vencimento",clientId:"foreign"}]){m.query.mockResolvedValueOnce([{reading}]);expect((await call()).status).toBe(409);}
 expect(m.update).not.toHaveBeenCalled();
});
it("requires session, edit permission and the supervisor scope; closed/active audits respect the workflow lock",async()=>{
 m.member.mockResolvedValueOnce(null);expect((await call()).status).toBe(401);
 m.permissions.mockResolvedValueOnce({AUDIT:{canView:true,canEdit:false}});expect((await call()).status).toBe(403);
 m.member.mockResolvedValueOnce({organizationId:"org",userId:"manager",role:"MANAGER"});await call();expect(m.audit.mock.calls[0][0].where).toMatchObject({organizationId:"org",supervisorId:"manager"});
 const {AuditConflict}=await import("@/modules/audit/server/workflow");m.lock.mockRejectedValueOnce(new AuditConflict("Auditoria finalizada"));expect((await call()).status).toBe(409);
});
