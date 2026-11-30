import {expect,it} from "vitest";
import {businessMinutesBetween,createBusinessCalendar,serviceCountingStart} from "./business-clock";
import {nonWorkingCalendar} from "@/modules/operations/holiday-calendar";
import defaults from "./service-calendar-defaults.json";
const calendar=createBusinessCalendar();const time=(value:string)=>new Date(value+"-03:00");
it("defers weekend arrivals until 08h30 of the next working day",()=>{
 expect(serviceCountingStart(time("2026-12-05T12:00"),calendar)).toEqual(time("2026-12-07T08:30"));
 expect(businessMinutesBetween(time("2026-12-05T12:00"),time("2026-12-07T08:29"),calendar)).toBe(0);
 expect(businessMinutesBetween(time("2026-12-05T12:00"),time("2026-12-07T08:45"),calendar)).toBe(15);
});
it("never pauses weekday arrivals, including Friday evenings, nights and weekends",()=>{
 expect(businessMinutesBetween(time("2026-12-04T17:30"),time("2026-12-07T08:30"),calendar)).toBe(3780);
 expect(businessMinutesBetween(time("2026-12-07T07:00"),time("2026-12-07T08:00"),calendar)).toBe(60);
 expect(businessMinutesBetween(time("2026-12-07T18:00"),time("2026-12-08T08:30"),calendar)).toBe(870);
 expect(businessMinutesBetween(time("2026-12-05T12:00"),time("2026-12-12T08:30"),calendar)).toBe(7200);
});
it("defers DF holidays and confirmed closures, including the year boundary",()=>{
 for(const arrival of ["2026-12-24T09:00","2026-12-25T12:00"])expect(serviceCountingStart(time(arrival),calendar)).toEqual(time("2026-12-28T08:30"));
 expect(serviceCountingStart(time("2026-12-31T12:00"),calendar)).toEqual(time("2027-01-04T08:30"));
 expect(serviceCountingStart(time("2027-02-08T12:00"),calendar)).toEqual(time("2027-02-10T08:30"));
 expect(serviceCountingStart(time("2027-05-27T12:00"),calendar)).toEqual(time("2027-05-28T08:30"));
 expect(serviceCountingStart(time("2027-11-30T12:00"),calendar)).toEqual(time("2027-12-01T08:30"));
});
it("applies reset floors after the original eligibility, without gating a weekday arrival again",()=>{
 expect(businessMinutesBetween(time("2026-12-04T17:00"),time("2026-12-06T09:00"),calendar,time("2026-12-05T09:00"))).toBe(1440);
 expect(businessMinutesBetween(time("2026-12-05T10:00"),time("2026-12-07T08:45"),calendar,time("2026-12-07T08:00"))).toBe(15);
});
it("preserves custom closures and handles invalid, missing, reversed and answered-before-start intervals",()=>{
 const custom=createBusinessCalendar(["2027-05-28"]);
 expect(serviceCountingStart(time("2027-05-27T12:00"),custom)).toEqual(time("2027-05-31T08:30"));
 expect(businessMinutesBetween(null,new Date(),custom)).toBeNull();expect(businessMinutesBetween(new Date("invalid"),new Date(),custom)).toBeNull();
 expect(businessMinutesBetween(time("2027-05-28T09:00"),time("2027-05-28T08:00"),custom)).toBe(0);
});
it("maps all nonworking dates without inventing bridges or public-sector-only half-days",()=>{
 expect(nonWorkingCalendar("2026-12-01","2026-12-31",defaults.holidays).map(row=>row.date)).toEqual(["2026-12-05","2026-12-06","2026-12-12","2026-12-13","2026-12-19","2026-12-20","2026-12-24","2026-12-25","2026-12-26","2026-12-27","2026-12-31"]);
 const days=nonWorkingCalendar("2027-01-01","2027-12-31",defaults.holidays);expect(days).toHaveLength(117);
 expect(days.some(row=>row.date==="2027-02-10")).toBe(false);expect(days.some(row=>row.date==="2027-05-28")).toBe(false);
});
