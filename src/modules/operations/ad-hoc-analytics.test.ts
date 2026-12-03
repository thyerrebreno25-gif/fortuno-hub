import {expect,it} from "vitest";
import {analyticsPeriod,buildOperationsAnalytics,type AnalyticsEntry} from "./analytics";
const period=analyticsPeriod("2026-12-03","2026-12-03"),person={id:"u",name:"Ana",email:"a@test"};
const entry:AnalyticsEntry={id:"e",activityId:"ad-hoc:2026-12-03:u:c",userId:"u",startedAt:new Date("2026-12-03T12:00Z"),endedAt:new Date("2026-12-03T12:30Z"),seconds:1800,source:"AD_HOC",user:person,activity:{id:"ad-hoc:2026-12-03:u:c",title:"Atividades avulsas",status:"COMPLETED",scheduledDate:"2026-12-03",createdAt:new Date("2026-12-03T12:00Z"),dueAt:null,completedAt:null,responsibleId:"u",team:"Elite do Fluxo",clientCluster:"A",client:{id:"c",name:"Cliente",cluster:"A"},process:{id:"ad-hoc",name:"Atividades avulsas"},responsible:person}};
it("adds avulsa time to client, collaborator and team totals without inflating planned work, completions or overdue counts",()=>{
 const result=buildOperationsAnalytics([], [entry],period,new Date("2026-12-03T15:00Z"));
 expect(result.summary).toMatchObject({seconds:1800,planned:0,completed:0,pending:0,overdue:0});
 expect(result.byClient[0]).toMatchObject({id:"c",seconds:1800,planned:0});expect(result.byOperator[0]).toMatchObject({id:"u",seconds:1800});expect(result.byProcess[0]).toMatchObject({id:"ad-hoc",seconds:1800});
});
