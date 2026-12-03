import {brazilDay} from "./analytics";
export const AD_HOC_PROCESS_ID="ad-hoc";
export function adHocDay(now=new Date()){
 const day=brazilDay(now),closesAt=new Date(day+"T20:00:00-03:00");
 return {day,closesAt:closesAt.toISOString(),closed:now>=closesAt};
}
export function boundedAdHocEntry<T extends {day:string;startedAt:Date;endedAt:Date|null;seconds:number}>(entry:T,now=new Date()):T{
 const cutoff=new Date(entry.day+"T20:00:00-03:00");
 if(entry.endedAt&&entry.endedAt<=cutoff)return entry;
 if(now<cutoff&&!entry.endedAt)return entry;
 return {...entry,endedAt:cutoff,seconds:Math.max(0,Math.floor((+cutoff-+entry.startedAt)/1000))};
}
export type AdHocClient={id:string;name:string;team:string|null;roles:string[];seconds:number;startedAt:string|null;inPortfolio:boolean};
export type AdHocDay={day:string;closesAt:string;closed:boolean;serverNow:string;canEdit:boolean;clients:AdHocClient[]};
export type AdHocSummary={from:string;to:string;seconds:number;rows:Array<{clientId:string;client:string;team:string|null;seconds:number;people:Array<{userId:string;name:string;seconds:number}>}>};
