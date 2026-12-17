import {expect,it} from "vitest";
import {buildOperatorWorkload} from "./workload";
import {analyticsPeriod,type AnalyticsActivity} from "./analytics";
const person={id:"u",name:"Pessoa",email:"u@test"},period=analyticsPeriod("2026-11-01","2026-11-12"),now=new Date("2026-11-12T12:00:00Z");
const a={id:"a",title:"Atividade",status:"OPEN",scheduledDate:"2026-11-12",createdAt:"2026-11-01T12:00:00Z",dueAt:"2026-11-12T18:00:00Z",completedAt:null,responsibleId:"u",responsible:person,team:null,clientCluster:null,client:{id:"c",name:"Cliente",cluster:"A"},process:{id:"p",name:"Processo"}} satisfies AnalyticsActivity;
it("uses mutually exclusive open buckets and distinguishes penalty risk from actual fines",()=>{const rows=buildOperatorWorkload([a,{...a,id:"late",scheduledDate:"2026-11-11",dueAt:"2026-11-11T12:00:00Z"},{...a,id:"risk",scheduledDate:"2026-11-11",dueAt:"2026-11-11T12:00:00Z",subjectToFine:true},{...a,id:"blocked",status:"BLOCKED",scheduledDate:null,dueAt:null}],[person],period,now);expect(rows[0]).toMatchObject({total:4,open:4,onTime:1,overdue:1,fineRisk:1,undated:1,blocked:1});});
it("counts completion by recorded deadline and completion time, excluding disregarded activities from the percentage",()=>{const rows=buildOperatorWorkload([{...a,status:"COMPLETED",completedAt:"2026-11-12T14:00:00Z"},{...a,id:"late",status:"COMPLETED",completedAt:"2026-11-13T03:00:01Z"},{...a,id:"none",status:"COMPLETED",completedAt:null},{...a,id:"disregarded",status:"DISREGARDED"}],[person],period,now);expect(rows[0]).toMatchObject({total:4,completed:3,completedOnTime:1,completedLate:1,completedUndated:1,disregarded:1,completion:100});});
it("keeps empty real collaborators visible and groups unassigned tasks without inventing an owner",()=>{const rows=buildOperatorWorkload([{...a,responsibleId:null,responsible:null},{...a,id:"old",scheduledDate:"2026-10-31"}],[person],period,now);expect(rows.find(r=>r.id==="u")).toMatchObject({total:0,completion:0});expect(rows.find(r=>r.id==="UNASSIGNED")).toMatchObject({total:1,open:1});});
it("shows only the tasks behind each workload number and caps previews without changing totals",()=>{
 const rows=buildOperatorWorkload([...Array.from({length:60},(_,index)=>({...a,id:`today-${index}`})),{...a,id:"risk",scheduledDate:"2026-11-11",dueAt:"2026-11-11T12:00:00Z",subjectToFine:true},{...a,id:"done",status:"COMPLETED",completedAt:"2026-11-12T14:00:00Z"}],[person],period,now);
 const row=rows[0];expect(row).toMatchObject({onTime:60,fineRisk:1,completed:1});expect(row.previews?.onTime).toHaveLength(50);expect(row.previews?.fineRisk.map(item=>item.id)).toEqual(["risk"]);expect(row.previews?.completedOnTime).toEqual([{id:"done",title:a.title,client:"Cliente",day:"2026-11-12"}]);expect(row.previews?.overdue).toBeUndefined();
});
it("keeps all 29 activities of today on time after their configured hour, and marks them overdue only on the next local day",()=>{
 const activities=Array.from({length:29},(_,index)=>({...a,id:String(index),dueAt:"2026-11-12T10:00:00Z"}));
 expect(buildOperatorWorkload(activities,[person],period,new Date("2026-11-13T02:59:59Z"))[0]).toMatchObject({open:29,onTime:29,overdue:0});
 expect(buildOperatorWorkload(activities,[person],period,new Date("2026-11-13T03:00:00Z"))[0]).toMatchObject({open:29,onTime:0,overdue:29});
});

it("separates today's scheduled completion from the period, backlog and completions of old tasks",()=>{
 const tasks=[{...a,id:"today-done",status:"COMPLETED"},a,{...a,id:"ignored",status:"DISREGARDED"},{...a,id:"old-done",scheduledDate:"2026-11-01",status:"COMPLETED",completedAt:"2026-11-12"},{...a,id:"future",scheduledDate:"2026-11-13"},{...a,id:"undated",scheduledDate:null,status:"COMPLETED"}];
 const row=buildOperatorWorkload(tasks,[person],period,now)[0];expect(row.today).toEqual({total:2,completed:1,percentage:50});expect(row.completion).toBe(75);
 const outside=buildOperatorWorkload(tasks,[person],analyticsPeriod("2026-10-01","2026-10-31"),now)[0];expect(outside.total).toBe(0);expect(outside.today?.percentage).toBe(50);
});
