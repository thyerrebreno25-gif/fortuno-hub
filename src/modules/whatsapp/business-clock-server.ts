import "server-only";
import {prisma} from "@/lib/prisma";
import {createBusinessCalendar,type BusinessCalendar} from "./business-clock";
const cached=new Map<string,{until:number;calendar:BusinessCalendar}>();
const pending=new Map<string,Promise<BusinessCalendar>>();
export async function serviceCalendar(organizationId:string):Promise<BusinessCalendar>{
 const saved=cached.get(organizationId);if(saved&&saved.until>Date.now())return saved.calendar;
 const running=pending.get(organizationId);if(running)return running;
 const request=prisma.operationHoliday.findMany({where:{organizationId},select:{date:true}}).then(rows=>{
  const calendar=createBusinessCalendar(rows.map(row=>row.date.toISOString().slice(0,10)));
  if(cached.size>=100)cached.delete(cached.keys().next().value!);
  cached.set(organizationId,{until:Date.now()+60000,calendar});return calendar;
 }).finally(()=>pending.delete(organizationId));pending.set(organizationId,request);return request;
}
