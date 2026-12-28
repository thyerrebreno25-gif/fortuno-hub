import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/lib/prisma",()=>({prisma:{}}));
const m=vi.hoisted(()=>({rows:vi.fn(),member:vi.fn()}));
import {automaticDependencies,automaticRoutineSchedule} from "./automatic-routines-server";
import {routineEditSchema,type RoutineEdit} from "./edit-model";
import {routineDates} from "./routine-edit-plan";
const db={operationClientProcess:{findMany:m.rows},organizationMember:{findFirst:m.member}} as never;
const row=(name:string,responsibleId:string|null="receipts-owner",patch:object={})=>({clientId:"client",process:{name},responsibleId,recurrenceType:"WEEKLY",recurrenceData:{weekdays:[2,4],startDate:"2026-12-01"},...patch});
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({userId:"owner"});m.rows.mockResolvedValue([]);});
it("takes accounting's default from the report owner rather than the manager or audit owner",async()=>{
 m.rows.mockResolvedValue([row("Envio de Relatório","report-owner"),row("Auditoria Quinzenal","audit-owner")]);
 expect((await automaticDependencies(db,"org","client","accountingInfo")).owner).toBe("report-owner");
 expect(m.rows.mock.calls[0][0].where).toEqual({clientId:"client",active:true,client:{organizationId:"org"}});
 expect(m.member.mock.calls[0][0].where).toMatchObject({organizationId:"org",userId:"report-owner",role:{not:"CLIENT"}});
});
it("uses the receipt reconciliation, not payment reconciliation, and snapshots only payment schedules",async()=>{
 m.rows.mockResolvedValue([row("Conciliação de Recebimentos"),row("Conciliação de Pagamentos","payment-owner"),row("Agenda de Pagamentos","payment-owner",{recurrenceData:{weekdays:[2,4],startDate:"2026-12-01",privateField:"excluded"}})]);
 const result=await automaticRoutineSchedule(db,"org","client","Lançamento de Recebimento","2026-12-01");
 expect(result).toMatchObject({defaultOwner:"receipts-owner",recurrenceData:{paymentWindows:[{recurrenceType:"WEEKLY",recurrenceData:{weekdays:[2,4],startDate:"2026-12-01"}}]}});
});
it("rejects conflicting sources, foreign owners, or missing payment windows without inventing defaults",async()=>{
 m.rows.mockResolvedValue([row("Conciliação de Recebimentos","one"),row("Conciliação de Recebimentos","two")]);
 await expect(automaticDependencies(db,"org","client","acquirerImport")).rejects.toMatchObject({status:409});
 m.rows.mockResolvedValue([row("Conciliação de Recebimentos")]);m.member.mockResolvedValue(null);
 expect((await automaticDependencies(db,"org","client","acquirerImport")).owner).toBeNull();
 await expect(automaticDependencies(db,"org","client","receiptPosting")).rejects.toMatchObject({status:409});
 expect((await automaticDependencies(db,"org","client","receiptPosting",true)).windows).toEqual([]);
});
it("explicitly schedules receipts without a payment agenda and discards stale linked calendar fields",async()=>{
 m.rows.mockResolvedValue([row("Conciliação de Recebimentos")]);
 const requested:RoutineEdit={expectedUpdatedAt:"2026-12-01T12:00:00Z",responsibleId:"manual-owner",team:null,priority:"MEDIUM",notifyClient:false,auditEnabled:false,recurrenceType:"WEEKLY",recurrenceData:{startDate:"2026-12-01",endDate:null,dueTime:"18:00",interval:1,dailyMode:"BUSINESS_DAYS",weekdays:[1,3,5],monthDays:[],holidayBehavior:"PREVIOUS_BUSINESS_DAY",receiptCalendarMode:"INDEPENDENT",standardPolicy:"RECEIPT_PAYMENT_WINDOWS_V1",paymentWindows:[]}};
 const parsed=routineEditSchema.parse(requested);
 const result=await automaticRoutineSchedule(db,"org","client","Lançamento de Recebimento","2026-12-01","18:00",false,"manual-owner",parsed);
 expect(result).toMatchObject({defaultOwner:"manual-owner",recurrenceType:"WEEKLY",recurrenceData:{receiptCalendarMode:"INDEPENDENT",weekdays:[1,3,5]}});
 expect(result!.recurrenceData).not.toHaveProperty("standardPolicy");expect(result!.recurrenceData).not.toHaveProperty("paymentWindows");
 expect([...routineDates({...parsed,...result!},"2026-12-28","2026-12-31",new Set()).keys()]).toEqual(["2026-12-28","2026-12-30"]);
 await expect(automaticRoutineSchedule(db,"org","client","Lançamento de Recebimento","2026-12-01")).rejects.toMatchObject({status:409});
});
