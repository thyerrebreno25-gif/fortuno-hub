import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({rows:vi.fn(),dependencies:vi.fn(),edit:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{operationClientProcess:{findMany:m.rows}}}));
vi.mock("./automatic-routines-server",()=>({automaticDependencies:m.dependencies}));
vi.mock("./routine-edit-server",()=>({editRoutine:m.edit}));
import {refreshAutomaticRoutine,refreshReceiptWindows,refreshReceiptWindowsSafely} from "./automatic-routines-refresh";
import {automaticSchedule} from "./automatic-routines";
const member={userId:"manager",organizationId:"org"} as never;
const row={id:"routine",clientId:"client",updatedAt:new Date("2026-12-01T12:00Z"),responsibleId:"manual-owner",team:null,priority:"MEDIUM" as const,notifyClient:false,auditEnabled:false,recurrenceData:{startDate:"2026-12-01"},process:{name:"Lançamento de Recebimento"}};
beforeEach(()=>{vi.resetAllMocks();m.dependencies.mockResolvedValue({owner:"new-default",windows:[]});});
it("refreshes changed calendars from tomorrow, preserving configured owners and handling the last window being unchecked",async()=>{
 expect(await refreshAutomaticRoutine(member,row)).toBe(true);
 expect(m.dependencies).toHaveBeenCalledWith(expect.anything(),"org","client","receiptPosting",true,"manual-owner");
 expect(m.edit).toHaveBeenCalledWith(member,"routine",expect.objectContaining({responsibleId:"manual-owner",expectedUpdatedAt:row.updatedAt.toISOString(),recurrenceData:expect.objectContaining({paymentWindows:[]})}),{futureOnly:true});
});
it("does not regenerate an already normalized calendar or overwrite an independent owner",async()=>{
 const schedule=automaticSchedule("receiptPosting","2026-12-01");
 expect(await refreshAutomaticRoutine(member,{...row,recurrenceData:{...schedule.recurrenceData,standardCalendarReady:true}})).toBe(false);
 expect(m.edit).not.toHaveBeenCalled();
 // A partially generated activation remains resumable even with the right policy marker.
 expect(await refreshAutomaticRoutine(member,{...row,recurrenceData:schedule.recurrenceData})).toBe(true);
});
it("scopes source-change followups to this client's receipt routines, retaining a recoverable warning on failure",async()=>{
 m.rows.mockResolvedValue([row,{...row,id:"other",process:{name:"Conciliação de Recebimentos"}}]);
 await refreshReceiptWindows(member,"client");expect(m.edit).toHaveBeenCalledOnce();
 expect(m.rows.mock.calls[0][0].where).toEqual({active:true,clientId:"client",client:{organizationId:"org"}});
 m.edit.mockRejectedValue(new Error("temporary"));expect(await refreshReceiptWindowsSafely(member,"client")).toContain("ficou pendente");
});
it("leaves explicitly independent receipt calendars alone when source agendas or the panel refresh",async()=>{
 const independent={...row,recurrenceData:{startDate:"2026-12-01",receiptCalendarMode:"INDEPENDENT",weekdays:[1,3,5]}};
 expect(await refreshAutomaticRoutine(member,independent)).toBe(false);
 m.rows.mockResolvedValue([independent]);await refreshReceiptWindows(member,"client");
 expect(m.dependencies).not.toHaveBeenCalled();expect(m.edit).not.toHaveBeenCalled();
});
