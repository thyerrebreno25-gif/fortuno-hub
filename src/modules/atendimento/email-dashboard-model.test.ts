import {CLIENT_GROUPS} from "@/modules/clients/groups";
import {expect,it} from "vitest";
import {buildEmailDashboard,type DashboardKind,type DashboardCount} from "./email-dashboard-model";
it("separa recebimentos, resoluções e estoque atual, inclusive quando abertos superam os recebidos",()=>{
 const counts=Object.fromEntries(["received","resolved","open","responded","waiting","unanswered","spam"].map(k=>[k,[]])) as unknown as Record<DashboardKind,DashboardCount[]>;
 counts.received=[{clientId:"c",assignedToId:"u",_count:{_all:3}}];counts.open=[{clientId:"c",assignedToId:"u",_count:{_all:8}}];counts.resolved=[{clientId:"c",assignedToId:"v",_count:{_all:2}}];
 const data=buildEmailDashboard(counts,[{id:"c",name:"Cliente",team:"Equipe"}],[{id:"u",name:"Ana",email:"a@example.test"},{id:"v",name:"Bia",email:"b@example.test"}]);
 expect(data.summary).toMatchObject({received:3,resolved:2,open:8});expect(data.teams[0]).toMatchObject({name:"Equipe",received:3,resolved:2,open:8});expect(data.operators.find(p=>p.id==="v")?.resolved).toBe(2);
});

it("une tickets financeiros no grupo sem alterar os totais por operador ou equipe",()=>{
 const group=CLIENT_GROUPS[0],counts=Object.fromEntries(["received","resolved","open","responded","waiting","unanswered","spam"].map(k=>[k,[]])) as unknown as Record<DashboardKind,DashboardCount[]>;
 counts.received=group.clientIds.map(id=>({clientId:id,assignedToId:"u",_count:{_all:2}}));counts.open=group.clientIds.map(id=>({clientId:id,assignedToId:"u",_count:{_all:3}}));
 const result=buildEmailDashboard(counts,group.clientIds.map((id,i)=>({id,name:"Unidade "+i,team:"Equipe"})),[{id:"u",name:"Ana",email:"a@example.test"}]);
 expect(result.clients).toHaveLength(1);expect(result.clients[0]).toMatchObject({id:group.id,name:group.name,received:10,open:15});expect(result.summary.received).toBe(10);expect(result.operators[0].received).toBe(10);expect(result.teams[0].open).toBe(15);
});
