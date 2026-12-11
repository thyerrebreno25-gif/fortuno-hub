import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({members:vi.fn(),notices:vi.fn(),create:vi.fn(),update:vi.fn(),recipientUpdate:vi.fn(),recipientCreate:vi.fn(),recipientDelete:vi.fn(),raw:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:async(work:(tx:unknown)=>Promise<unknown>)=>work({$executeRaw:m.raw,organizationMember:{findMany:m.members},notice:{findMany:m.notices,create:m.create,update:m.update},noticeRecipient:{updateMany:m.recipientUpdate,createMany:m.recipientCreate,deleteMany:m.recipientDelete}})}}));
vi.mock("@/modules/management/operator-report-google",()=>({readReportSpace:vi.fn(),reportChatAccessToken:vi.fn()}));
vi.mock("@/modules/purchase-invoices/server/crypto",()=>({decryptIntegrationSecret:vi.fn()}));
vi.mock("@/modules/whatsapp/uazapi",()=>({instanceState:vi.fn(),uazapiRequest:vi.fn()}));
import {alertRecipients,incidentPrefix,reconcileHealthIncidents} from "./health-monitor";
import type {IntegrationHealth} from "./health-model";
const error:IntegrationHealth={id:"gmail:mail",name:"Gmail",provider:"Gmail",processes:"Recebimento",critical:true,status:"ERROR",detail:"Reconecte a caixa",action:"Reconectar",href:"/atendimento",confirmedAt:null};
beforeEach(()=>{vi.clearAllMocks();m.members.mockResolvedValue([{id:"master",role:"MASTER"},{id:"admin",role:"ADMIN"}]);m.notices.mockResolvedValue([]);});
it("targets active owners before fallback administrators",()=>{
 expect(alertRecipients([{role:"MASTER",id:"m"},{role:"ADMIN",id:"a"}])).toEqual([{role:"MASTER",id:"m"}]);
 expect(alertRecipients([{role:"ADMIN",id:"a"},{role:"MANAGER",id:"g"}])).toEqual([{role:"ADMIN",id:"a"}]);
});
it("opens one incident, keeps it while the failure persists and closes it only on confirmed recovery",async()=>{
 await reconcileHealthIncidents("org",[error]);
 const incident=m.create.mock.calls[0][0].data;
 expect(incident).toMatchObject({organizationId:"org",scope:"MEMBERS",priority:"CRITICAL",recipients:{create:[{memberId:"master"}]}});
 expect(incident.id.startsWith(incidentPrefix("org"))).toBe(true);
 m.notices.mockResolvedValue([{id:incident.id,body:incident.body}]);m.create.mockClear();
 await reconcileHealthIncidents("org",[error]);expect(m.create).not.toHaveBeenCalled();expect(m.update).not.toHaveBeenCalled();
 await reconcileHealthIncidents("org",[{...error,status:"UNKNOWN"}]);expect(m.update).not.toHaveBeenCalled();
 await reconcileHealthIncidents("org",[{...error,status:"HEALTHY"}]);expect(m.update).toHaveBeenCalledWith(expect.objectContaining({data:{closedAt:expect.any(Date)}}));expect(m.recipientUpdate).toHaveBeenCalled();
});
it("a failed provider query cannot close an existing incident for one of its accounts",async()=>{
 await reconcileHealthIncidents("org",[error]);const incident=m.create.mock.calls[0][0].data;
 m.notices.mockResolvedValue([{id:incident.id,body:incident.body}]);
 await reconcileHealthIncidents("org",[{...error,id:"gmail",status:"UNKNOWN"}]);expect(m.update).not.toHaveBeenCalled();
});
it("keeps paused or never configured optional integrations quiet",async()=>{
 await reconcileHealthIncidents("org",[{...error,status:"PAUSED"},{...error,id:"optional",status:"NOT_CONFIGURED"}]);expect(m.create).not.toHaveBeenCalled();
 expect(m.notices.mock.calls[0][0].where.organizationId).toBe("org");
});
