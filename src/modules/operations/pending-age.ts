import {clientViewIdentity} from "@/modules/clients/groups";
import {activityDueDay,activityOverdue,operationToday} from "./activity-deadline";
import type {AnalyticsActivity} from "./analytics";
export type PendingAgeItem={id:string;name:string;detail:string;days:number;count:number;blocked:number};
export type PendingAgeRanking={activities:PendingAgeItem[];operators:PendingAgeItem[];clients:PendingAgeItem[];undated:number;day:string};
export function buildPendingAge(activities:AnalyticsActivity[],now:Date):PendingAgeRanking{
 const today=operationToday(now),operators=new Map<string,PendingAgeItem>(),clients=new Map<string,PendingAgeItem>(),rows:PendingAgeItem[]=[];
 let undated=0;
 const add=(map:Map<string,PendingAgeItem>,id:string,name:string,days:number,blocked:number)=>{const row=map.get(id)||{id,name,detail:"",days:0,count:0,blocked:0};row.days=Math.max(row.days,days);row.count++;row.blocked+=blocked;map.set(id,row);};
 for(const a of activities){
  if(["COMPLETED","DISREGARDED"].includes(a.status))continue;
  const day=activityDueDay(a);if(!day){undated++;continue;}if(day>today)continue;
  const days=Math.max(0,Math.floor((Date.parse(today+"T00:00:00Z")-Date.parse(day+"T00:00:00Z"))/86400000)),blocked=Number(a.status==="BLOCKED"),client=clientViewIdentity(a.client);
  rows.push({id:a.id,name:a.title,detail:client.name+" · "+(a.responsible?.name||a.responsible?.email||"Sem responsável"),days,count:1,blocked});
  add(operators,a.responsibleId||"UNASSIGNED",a.responsible?.name||a.responsible?.email||"Sem responsável",days,blocked);
  if(activityOverdue(a,now))add(clients,client.id,client.name,days,blocked);
 }
 const sort=(items:PendingAgeItem[])=>items.sort((a,b)=>b.days-a.days||b.count-a.count||a.name.localeCompare(b.name,"pt-BR")||a.id.localeCompare(b.id)).slice(0,10);
 return {activities:sort(rows),operators:sort([...operators.values()]),clients:sort([...clients.values()]),undated,day:today};
}
