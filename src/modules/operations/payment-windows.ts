import type {PaymentWindow} from "./automatic-routines";
import {matchesRecurrence,type RecurrenceData} from "./recurrence-matcher";
import {routineOccurrenceDay} from "./routine-calendar";
const cache=new Map<string,Set<string>>();
/** Compile a union of effective dates, preserving each agenda's own holiday rule and interval. */
export function paymentWindowOccurrence(day:string,windows:PaymentWindow[],holidays:Set<string>){
 const month=day.slice(0,7),key=JSON.stringify([month,windows,[...holidays].sort()]);let dates=cache.get(key);
 if(!dates){
  dates=new Set();const first=new Date(month+"-01T12:00Z"),last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0,12));
  for(let at=+first-370*86400000;at<=+last+370*86400000;at+=86400000){
   const source=new Date(at),sourceDay=source.toISOString().slice(0,10);
   for(const window of windows){const data=window.recurrenceData as RecurrenceData;if(!matchesRecurrence(window.recurrenceType,data,source))continue;
    const effective=routineOccurrenceDay(window.recurrenceType,data,sourceDay,holidays);if(effective?.startsWith(month))dates.add(effective);
   }
  }
  if(cache.size>=200)cache.delete(cache.keys().next().value!);cache.set(key,dates);
 }
 return dates.has(day)?day:null;
}
