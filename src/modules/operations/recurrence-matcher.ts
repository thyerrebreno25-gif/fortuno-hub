import {operationWeekend} from "./business-days";
import {nextBusinessRoutine,previousBusinessRoutine} from "./routine-calendar";
export type RecurrenceData = {
  reportCluster?:string;
  interval?: number;
  weekdays?: number[];
  monthDays?: number[];
  startDate?: string;
  endDate?: string | null;
  dueTime?: string;
  dailyMode?: "ALL_DAYS" | "BUSINESS_DAYS" | "CUSTOM_DAYS";
  holidayBehavior?: "KEEP" | "PREVIOUS_BUSINESS_DAY" | "NEXT_BUSINESS_DAY" | "SKIP";
};
const DAY=86400000;
const startOfDay=(date:Date)=>new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()));
const dateKey=(date:Date)=>date.toISOString().slice(0,10);
const parseDate=(value?:string|null)=>value?new Date(value+"T12:00Z"):null;
export function matchesRecurrence(type: string, data: RecurrenceData | null | undefined, date: Date) {
  if(operationWeekend(dateKey(date))&&!nextBusinessRoutine(type,data)&&!previousBusinessRoutine(type,data))return false;
  const cfg=data||{}; const current=startOfDay(date); const start=parseDate(cfg.startDate)||current; const end=parseDate(cfg.endDate);
  if(current<startOfDay(start)) return false; if(end&&current>startOfDay(end)) return false;
  if(type==="ONCE") return dateKey(current)===dateKey(start);
  if(type==="DAILY") {
    const mode=cfg.dailyMode||"ALL_DAYS";
    if(mode==="CUSTOM_DAYS" && !(cfg.weekdays||[]).includes(current.getUTCDay())) return false;
    const days=Math.floor((current.getTime()-startOfDay(start).getTime())/DAY);
    return days%Math.max(1,Number(cfg.interval||1))===0;
  }
  if(type==="WEEKLY") {
    const weekdays=cfg.weekdays?.length?cfg.weekdays:[start.getUTCDay()];
    if(!weekdays.includes(current.getUTCDay())) return false;
    const weeks=Math.floor((current.getTime()-startOfDay(start).getTime())/(DAY*7));
    return weeks%Math.max(1,Number(cfg.interval||1))===0;
  }
  if(type==="MONTHLY") {
    const days=cfg.monthDays?.length?cfg.monthDays:[start.getUTCDate()];
    if(!days.includes(current.getUTCDate())) return false;
    const months=(current.getUTCFullYear()-start.getUTCFullYear())*12+current.getUTCMonth()-start.getUTCMonth();
    return months%Math.max(1,Number(cfg.interval||1))===0;
  }
  if(type==="CUSTOM") return (!(cfg.weekdays||[]).length||(cfg.weekdays||[]).includes(current.getUTCDay()))&&(!(cfg.monthDays||[]).length||(cfg.monthDays||[]).includes(current.getUTCDate()));
  return false;
}
