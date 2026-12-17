import {expect,it} from "vitest";
import {CLIENT_GROUPS} from "@/modules/clients/groups";
import {buildPendingAge} from "./pending-age";
import type {AnalyticsActivity} from "./analytics";
const now=new Date("2026-12-17T15:00Z");
const a={id:"a",title:"Atividade",status:"OPEN",scheduledDate:"2026-12-17",dueAt:null,createdAt:"2026-12-01",completedAt:null,responsibleId:"u",responsible:{id:"u",name:"Pessoa",email:"p@test"},team:null,clientCluster:null,client:{id:"c",name:"Cliente",cluster:"A"},process:{id:"p",name:"Processo"}} satisfies AnalyticsActivity;
it("ranks pending age by scheduled civil day, excludes completed, future and disregarded, and flags blocked",()=>{
 const result=buildPendingAge([a,{...a,id:"old",scheduledDate:"2026-12-01",status:"BLOCKED"},{...a,id:"done",status:"COMPLETED",scheduledDate:"2026-11-01"},{...a,id:"ignored",status:"DISREGARDED"},{...a,id:"future",scheduledDate:"2026-12-18"},{...a,id:"undated",scheduledDate:null}],now);
 expect(result.activities.map(r=>[r.id,r.days,r.blocked])).toEqual([["old",16,1],["a",0,0]]);
 expect(result.operators[0]).toMatchObject({count:2,days:16,blocked:1});expect(result.clients[0]).toMatchObject({count:1,days:16});expect(result.undated).toBe(1);
});
it("unifies group clients while preserving separate activities",()=>{
 const group=CLIENT_GROUPS[0];const result=buildPendingAge(group.clientIds.map((id,index)=>({...a,id:"a"+index,client:{...a.client,id},scheduledDate:"2026-12-10"})),now);
 expect(result.activities).toHaveLength(5);expect(result.clients).toHaveLength(1);expect(result.clients[0]).toMatchObject({id:group.id,name:group.name,count:5,days:7});
});
it("uses Brasília midnight and due date fallback without counting hours as extra days",()=>{
 const result=buildPendingAge([{...a,scheduledDate:null,dueAt:"2026-12-17T02:00:00Z"}],new Date("2026-12-18T02:59:59Z"));
 expect(result.day).toBe("2026-12-17");expect(result.activities[0].days).toBe(1);
});
