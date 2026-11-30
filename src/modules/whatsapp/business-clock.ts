import {operationBusinessDay,nextOperationBusinessDay} from "@/modules/operations/business-days";
import {nationalOperationHolidays} from "@/modules/operations/holiday-calendar";
import defaults from "./service-calendar-defaults.json";
export type BusinessCalendar={openingMinute:number;holidays:string[]};
const localDay=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"});
const sets=new WeakMap<BusinessCalendar,Set<string>>();
export function createBusinessCalendar(customDates:readonly string[]=[],lastYear=Math.max(2027,new Date().getUTCFullYear()+1)):BusinessCalendar{
 const holidays=new Set([...defaults.holidays.map(row=>row.date),...customDates]);
 for(let year=1970;year<=lastYear;year++)for(const day of nationalOperationHolidays(year))holidays.add(day.date);
 return {openingMinute:defaults.openingMinute,holidays:[...holidays].sort()};
}
export const defaultServiceCalendar=createBusinessCalendar();
function holidaySet(calendar:BusinessCalendar){let result=sets.get(calendar);if(!result){result=new Set(calendar.holidays);sets.set(calendar,result);}return result;}
/** Only nonworking arrivals are deferred. Once started, the clock runs continuously. */
export function serviceCountingStart(from:Date|string,calendar:BusinessCalendar=defaultServiceCalendar):Date{
 const original=new Date(from),day=localDay.format(original),holidays=holidaySet(calendar);
 if(operationBusinessDay(day,holidays))return original;
 const next=nextOperationBusinessDay(day,holidays);
 return new Date(+new Date(next+"T00:00:00-03:00")+calendar.openingMinute*60000);
}
export function businessMinutesBetween(from:Date|string|null|undefined,to:Date|string|null|undefined,calendar:BusinessCalendar=defaultServiceCalendar,floor:Date|null=null,rounding:"floor"|"round"="floor"):number|null{
 if(!from||!to)return null;
 const original=+new Date(from),end=+new Date(to);if(!Number.isFinite(original)||!Number.isFinite(end))return null;
 const start=Math.max(+serviceCountingStart(from,calendar),floor?+floor:-Infinity);
 return Math[rounding](Math.max(0,end-start)/60000);
}
