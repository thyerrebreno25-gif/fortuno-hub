import {expect,it,vi} from "vitest";
vi.mock("@/lib/prisma",()=>({prisma:{}}));
import {reportRoutineSchedule,fortnightAuditOwner,reportRoutine} from "./report-routine";
import {routineDates} from "./routine-edit-plan";
import {routineScheduleKey} from "./routine-schedule";
import {activityOverdue} from "./activity-deadline";
import type {RoutineEdit} from "./edit-model";
it("schedules one report per month on the cluster deadline without drifting from the creation day",()=>{
 for(const [cluster,day] of [["A",5],["B",6],["C",7]] as const){
  const schedule=reportRoutineSchedule(cluster,"2026-11-30");
  const input={...schedule,expectedUpdatedAt:"2026-11-30T12:00:00Z",responsibleId:"auditor",team:null,priority:"MEDIUM",notifyClient:false,auditEnabled:false} as RoutineEdit;
  const dates=routineDates(input,"2026-12-01","2027-01-31",new Set());
  expect(schedule.recurrenceData.monthDays).toEqual([day]);
  expect(dates.size).toBe(2);
  expect([...dates.keys()]).toContain("2026-12-07"); // 5/6 are the weekend; 7 is Monday.
  expect(schedule.recurrenceData.endDate).toBeNull();expect(schedule.recurrenceData.interval).toBe(1);
  expect(routineScheduleKey("MONTHLY",schedule.recurrenceData)).toBe(routineScheduleKey("MONTHLY",reportRoutineSchedule(cluster,"2027-02-20").recurrenceData));
 }
});
it("moves holiday and weekend occurrences to the next working day, without changing next month's reference",()=>{
 const input={...reportRoutineSchedule("A","2026-12-01")} as RoutineEdit;
 const dates=routineDates(input,"2026-12-01","2027-01-31",new Set(["2026-12-07"]));
 expect([...dates.keys()]).toEqual(["2026-12-08","2027-01-05"]);
});
it("keeps the task on time until the end of its effective deadline day in Brasilia",()=>{
 const task={scheduledDate:"2026-12-07T00:00:00Z",dueAt:"2026-12-07T21:00:00Z",status:"OPEN"};
 expect(activityOverdue(task,new Date("2026-12-08T02:59:59Z"))).toBe(false);
 expect(activityOverdue(task,new Date("2026-12-08T03:00:00Z"))).toBe(true);
});
const audit=(clientId:string,responsibleId:string,name="Auditoria Quinzenal")=>({clientId,responsibleId,process:{name},recurrenceType:"DAILY",recurrenceData:{interval:15}});
it("uses only this client's fortnightly audit owner, never the monthly audit, contracts, or another client",()=>{
 expect(fortnightAuditOwner([audit("client","auditor"),audit("other","foreign"),{...audit("client","monthly","Auditoria Mensal"),recurrenceType:"MONTHLY",recurrenceData:{}},audit("client","contracts","Auditoria de Contratos")],"client")).toBe("auditor");
 expect(fortnightAuditOwner([],"client")).toBeNull();
 expect(()=>fortnightAuditOwner([audit("client","a"),audit("client","b")],"client")).toThrow(/responsáveis diferentes/);
 expect(reportRoutine("Envio de Relatório")).toBe(true);expect(reportRoutine("Auditoria Quinzenal")).toBe(false);
});
