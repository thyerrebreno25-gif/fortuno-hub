import history from "./history.json";
import {sessionDay} from "@/modules/session/daily-policy";
export type Release={id:string;publishedAt:string;title:string;changes:Array<{area:string;type:string;text:string}>};
export const releaseHistory:Release[]=history;
export function dailyReleaseWindow(openedAt:Date){
 const day=sessionDay(openedAt),previous=new Date(day+"T12:00:00Z");previous.setUTCDate(previous.getUTCDate()-1);
 return {day,from:previous.toISOString().slice(0,10)+"T00:00:00-03:00",to:openedAt.toISOString()};
}
export function releasesBetween(from:string,to:string,entries:Release[]=releaseHistory){
 return entries.filter(entry=>Date.parse(entry.publishedAt)>=Date.parse(from)&&Date.parse(entry.publishedAt)<=Date.parse(to)).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
}
