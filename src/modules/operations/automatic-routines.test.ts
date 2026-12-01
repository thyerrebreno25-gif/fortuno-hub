import {expect,it} from "vitest";
import {automaticRoutine,automaticSchedule,type PaymentWindow} from "./automatic-routines";
import {routineDates} from "./routine-edit-plan";
import {routineColumns,columnsForRoutine,routineColumnNeedsFrequency} from "./routine-matrix";
import {routineScheduleKey} from "./routine-schedule";
import type {RoutineEdit} from "./edit-model";
import type {ConfiguredRoutine} from "./routine-filters";
const input=(kind:Parameters<typeof automaticSchedule>[0],windows:PaymentWindow[]=[]):RoutineEdit=>({expectedUpdatedAt:"2026-12-01T12:00:00Z",responsibleId:"operator",team:null,priority:"MEDIUM",notifyClient:false,auditEnabled:false,...automaticSchedule(kind,"2026-12-01",windows)});
const days=(form:RoutineEdit,from:string,to:string,holidays:string[]=[])=>[...routineDates(form,from,to,new Set(holidays)).keys()];
it("resets the two import dates each month and moves only off-day occurrences to the next working day",()=>{
 const dates=days(input("acquirerImport"),"2026-12-01","2027-03-31");
 expect(dates).toEqual(["2026-12-01","2026-12-16","2027-01-04","2027-01-18","2027-02-01","2027-02-16","2027-03-01","2027-03-16"]);
 expect(days(input("accountingInfo"),"2026-12-01","2027-03-31",["2027-02-10"])).toEqual(["2026-12-10","2027-01-11","2027-02-11","2027-03-10"]);
});
it("uses the union of actual payment days, with overlapping agendas creating just one receipt task",()=>{
 const windows:PaymentWindow[]=[{recurrenceType:"WEEKLY",recurrenceData:{startDate:"2026-12-01",weekdays:[1,5]}},{recurrenceType:"MONTHLY",recurrenceData:{startDate:"2026-12-01",monthDays:[5,16]}}];
 expect(days(input("receiptPosting",windows),"2026-12-01","2026-12-18",["2026-12-11"])).toEqual(["2026-12-04","2026-12-07","2026-12-10","2026-12-14","2026-12-16","2026-12-18"]);
 expect(days(input("receiptPosting"),"2026-12-01","2027-03-31")).toEqual([]);
});
it("respects source validity, intervals, and the source fortnightly holiday policy",()=>{
 const windows:PaymentWindow[]=[{recurrenceType:"WEEKLY",recurrenceData:{startDate:"2026-12-01",endDate:"2027-01-01",weekdays:[5],interval:2}}];
 expect(days(input("receiptPosting",windows),"2026-12-01","2027-01-31")).toEqual(["2026-12-04","2026-12-18","2027-01-04"]);
 // The source fortnightly cadence defers the New Year holiday to the next working day.
 expect(days(input("receiptPosting",windows),"2027-01-01","2027-01-31")).toEqual(["2027-01-04"]);
});
it("reuses existing custom sections without changing their switches or assigning unrelated processes",()=>{
 const processes=[{id:"old",name:"Importar Meios de Recebimento",department:"Rotinas configuradas"},{id:"yield",name:"Lançamento de Rendimento de Aplicação"}];
 const columns=routineColumns(processes);
 expect(columns.filter(c=>c.processId==="old").map(c=>c.id)).toEqual(["acquirer-import"]);
 expect(columns.filter(c=>c.processId==="yield").map(c=>c.id)).toEqual(["process-yield"]);
 expect(columnsForRoutine({processId:"old",process:processes[0]} as ConfiguredRoutine,columns)).toEqual(["acquirer-import"]);
 for(const id of ["acquirer-import","receipt-posting","accounting-info"])expect(routineColumnNeedsFrequency(columns.find(c=>c.id===id)!)).toBe(false);
 expect(automaticRoutine("Envio Info. Distribuição de Lucros")).toBeNull();
});
it("keeps fixed monthly activation idempotent across months while distinguishing changed payment calendars",()=>{
 const a=automaticSchedule("acquirerImport","2026-12-01"),b=automaticSchedule("acquirerImport","2027-01-01");
 expect(routineScheduleKey(a.recurrenceType,a.recurrenceData)).toBe(routineScheduleKey(b.recurrenceType,b.recurrenceData));
 const linked=automaticSchedule("receiptPosting","2026-12-01",[{recurrenceType:"WEEKLY",recurrenceData:{weekdays:[1]}}]);
 expect(routineScheduleKey(linked.recurrenceType,linked.recurrenceData)).not.toBe(routineScheduleKey("DAILY",automaticSchedule("receiptPosting","2026-12-01").recurrenceData));
});
