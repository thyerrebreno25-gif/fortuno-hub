import {expect,it} from "vitest";
import {buildEmailDashboard,type DashboardKind,type DashboardCount} from "./email-dashboard-model";
it("separa recebimentos, resoluções e estoque atual, inclusive quando abertos superam os recebidos",()=>{
 const counts=Object.fromEntries(["received","resolved","open","responded","waiting","unanswered","spam"].map(k=>[k,[]])) as unknown as Record<DashboardKind,DashboardCount[]>;
 counts.received=[{clientId:"c",assignedToId:"u",_count:{_all:3}}];counts.open=[{clientId:"c",assignedToId:"u",_count:{_all:8}}];counts.resolved=[{clientId:"c",assignedToId:"v",_count:{_all:2}}];
 const data=buildEmailDashboard(counts,[{id:"c",name:"Cliente",team:"Equipe"}],[{id:"u",name:"Ana",email:"a@example.test"},{id:"v",name:"Bia",email:"b@example.test"}]);
 expect(data.summary).toMatchObject({received:3,resolved:2,open:8});expect(data.teams[0]).toMatchObject({name:"Equipe",received:3,resolved:2,open:8});expect(data.operators.find(p=>p.id==="v")?.resolved).toBe(2);
});
