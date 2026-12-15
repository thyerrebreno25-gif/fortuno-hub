import {clientViewIdentity} from "@/modules/clients/groups";
export type DashboardKind="received"|"resolved"|"open"|"responded"|"waiting"|"unanswered"|"spam";
export type DashboardCount={clientId:string|null;assignedToId:string|null;_count:{_all:number}};
export type DashboardMetric={id:string;name:string;received:number;resolved:number;open:number;responded:number;waiting:number;unanswered:number;spam:number};
export const emptyEmailMetric=(id:string,name:string):DashboardMetric=>({id,name,received:0,resolved:0,open:0,responded:0,waiting:0,unanswered:0,spam:0});
export function buildEmailDashboard(counts:Record<DashboardKind,DashboardCount[]>,clients:Array<{id:string;name:string;team:string|null}>,users:Array<{id:string;name:string|null;email:string}>){
 const total=emptyEmailMetric("total","Total"),byClient=new Map<string,DashboardMetric>(),byUser=new Map<string,DashboardMetric>(),byTeam=new Map<string,DashboardMetric>(),catalog=new Map(clients.map(c=>[c.id,c])),people=new Map(users.map(u=>[u.id,u.name||u.email]));
 const get=(map:Map<string,DashboardMetric>,id:string,name:string)=>{if(!map.has(id))map.set(id,emptyEmailMetric(id,name));return map.get(id)!;};
 for(const kind of Object.keys(counts) as DashboardKind[])for(const group of counts[kind]){
  const client=group.clientId?catalog.get(group.clientId):undefined,identity=client?clientViewIdentity(client):null,team=client?.team||"Sem equipe",n=group._count._all;
  for(const row of [total,get(byClient,identity?.id||group.clientId||"NONE",identity?.name||"Cliente não identificado"),get(byUser,group.assignedToId||"NONE",group.assignedToId?people.get(group.assignedToId)||"Colaborador anterior":"Sem responsável"),get(byTeam,team,team)])row[kind]+=n;
 }
 const sorted=(map:Map<string,DashboardMetric>)=>[...map.values()].sort((a,b)=>b.open-a.open||b.received-a.received||a.name.localeCompare(b.name,"pt-BR"));
 return {summary:total,clients:sorted(byClient),operators:sorted(byUser),teams:sorted(byTeam)};
}
export type EmailDashboard=ReturnType<typeof buildEmailDashboard>&{from:string;to:string;scope:string;generatedAt:string;daily:Array<{day:string;received:number}>;options:{teams:string[];operators:Array<{value:string;label:string}>}};
