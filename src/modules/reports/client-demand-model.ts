import {clientViewId,groupClientRows} from "@/modules/clients/groups";
import {entryAllocation,type AnalyticsPeriod} from "@/modules/operations/analytics";
export type DemandClient={id:string;name:string;active:boolean;team:string|null;document?:string|null};
export type DemandEntry={id:string;clientId:string;userId:string;userName:string;startedAt:Date|string;endedAt:Date|string|null;seconds:number;source?:string;kind:"ROUTINE"|"AD_HOC"|"ONBOARDING"};
export type DemandSession={clientId:string|null;userId:string;userName:string;pageKey:string;startedAt:Date|string;lastSeenAt:Date|string;activeSeconds:number};
export type DemandTicket={id:string;clientId:string|null;source:string;status:string;isSpam:boolean;receivedAt:Date|string;resolvedAt:Date|string|null;assignedToId:string|null;assignee:string|null;resolvedById?:string|null;routingArea:string;emailCount:number;archived?:boolean;resolutions:Array<{at:Date|string;userId:string|null}>};
export type DemandActivity={id:string;clientId:string;responsibleId:string|null;status:string};
export type DemandExtra={clientId:string;imports?:number;onboardingOpen?:number;auditOpen?:number;obligationsPending?:number};
export const demandTime=(seconds:number)=>{const minutes=Math.round(Math.max(0,seconds)/60);return Math.floor(minutes/60)+"h "+String(minutes%60).padStart(2,"0")+"min";};
type Metrics={taskSeconds:number;routineSeconds:number;adHocSeconds:number;onboardingSeconds:number;serviceSeconds:number;activeServiceSeconds:number;overlapSeconds:number;runningSeconds:number;totalSeconds:number;planned:number;completed:number;whatsappReceived:number;whatsappOpen:number;whatsappResolved:number;emailReceived:number;emailTicketsReceived:number;emailTicketsOpen:number;emailTicketsResolved:number;imports:number;onboardingOpen:number;auditOpen:number;obligationsPending:number};
const empty=():Metrics=>({taskSeconds:0,routineSeconds:0,adHocSeconds:0,onboardingSeconds:0,serviceSeconds:0,activeServiceSeconds:0,overlapSeconds:0,runningSeconds:0,totalSeconds:0,planned:0,completed:0,whatsappReceived:0,whatsappOpen:0,whatsappResolved:0,emailReceived:0,emailTicketsReceived:0,emailTicketsOpen:0,emailTicketsResolved:0,imports:0,onboardingOpen:0,auditOpen:0,obligationsPending:0});
const stamp=(v:Date|string)=>+new Date(v);
function unionSeconds(intervals:Array<[number,number]>,from:number,to:number){
 const rows=intervals.map(([a,b])=>[Math.max(a,from),Math.min(b,to)] as [number,number]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);let seconds=0,end=from;
 for(const[a,b]of rows){seconds+=Math.max(0,b-Math.max(a,end))/1000;end=Math.max(end,b);}return seconds;
}
export function buildClientDemand(input:{clients:DemandClient[];entries:DemandEntry[];sessions:DemandSession[];tickets:DemandTicket[];activities:DemandActivity[];extras:DemandExtra[];operatorId?:string;people?:Array<{id:string;name:string}>},period:AnalyticsPeriod,now=new Date()){
 type Operator=Metrics&{id:string;name:string;clientIds:Set<string>};
 const operators=new Map<string,Operator>(),clients=new Map(input.clients.map(c=>[c.id,{...c,...empty(),share:0,operators:new Map<string,Operator>()}]));
 const operator=(id:string,name:string)=>{name=input.people?.find(p=>p.id===id)?.name||name;if(!operators.has(id))operators.set(id,{id,name,...empty(),clientIds:new Set()});return operators.get(id)!;};
 const pair=(clientId:string,userId:string,name:string)=>{const client=clients.get(clientId);if(!client)return [];const person=operator(userId,name);person.clientIds.add(clientId);if(!client.operators.has(userId))client.operators.set(userId,{id:userId,name,...empty(),clientIds:new Set([clientId])});return [client,person,client.operators.get(userId)!];};
 const intervals=new Map<string,Array<[number,number]>>();
 for(const e of input.entries){
  const allocation=entryAllocation(e,period,now);if(!allocation.seconds||!clients.has(e.clientId))continue;
  const start=stamp(e.startedAt),end=Math.min(e.endedAt?stamp(e.endedAt):+now,+now);
  if(end>start){const key=clientViewId(e.clientId)+":"+e.userId;const rows=intervals.get(key)||[];rows.push([start,end]);intervals.set(key,rows);}
  for(const row of pair(e.clientId,e.userId,e.userName)){row.taskSeconds+=allocation.seconds;row[e.kind==="AD_HOC"?"adHocSeconds":e.kind==="ONBOARDING"?"onboardingSeconds":"routineSeconds"]+=allocation.seconds;if(!e.endedAt)row.runningSeconds+=allocation.seconds;}
 }
 for(const s of input.sessions){
  if(!s.clientId||!clients.has(s.clientId)||!["whatsapp","email"].includes(s.pageKey))continue;
  const start=stamp(s.startedAt),end=Math.min(stamp(s.lastSeenAt),+now),from=Math.max(start,+period.start),to=Math.min(end,+period.end);
  if(to<=from||end<=start)continue;
  const active=Math.min(Math.max(0,s.activeSeconds),(end-start)/1000)*(to-from)/(end-start);
  const overlap=Math.min(active,active*unionSeconds(intervals.get(clientViewId(s.clientId)+":"+s.userId)||[],from,to)/((to-from)/1000));
  for(const row of pair(s.clientId,s.userId,s.userName)){row.activeServiceSeconds+=Math.round(active);row.overlapSeconds+=Math.round(overlap);row.serviceSeconds+=Math.max(0,Math.round(active)-Math.round(overlap));}
 }
 const within=(v:Date|string|null)=>Boolean(v&&stamp(v)>=+period.start&&stamp(v)<+period.end);
 for(const a of input.activities){const client=clients.get(a.clientId);if(!client)continue;const rows=a.responsibleId?pair(a.clientId,a.responsibleId,operators.get(a.responsibleId)?.name||"Colaborador"):[client];for(const row of rows){row.planned++;if(a.status==="COMPLETED")row.completed++;}}
 for(const t of input.tickets){
  const client=t.clientId?clients.get(t.clientId):null;if(!client||t.isSpam||t.status==="SPAM"||t.source==="WHATSAPP_SIMULATOR")continue;
  const wa=t.source==="WHATSAPP_API",financial=!wa&&["ACCOUNTS_PAYABLE","ACCOUNTS_RECEIVABLE"].includes(t.routingArea);
  const current=t.assignedToId?pair(client.id,t.assignedToId,t.assignee||"Colaborador"):[client];
  const open=!t.archived&&["NEW","IN_PROGRESS","WAITING_CUSTOMER","WAITING_INTERNAL"].includes(t.status);
  for(const row of !input.operatorId||t.assignedToId===input.operatorId?current:[]){if(wa){if(within(t.receivedAt))row.whatsappReceived++;if(open)row.whatsappOpen++;}else{row.emailReceived+=t.emailCount;if(financial){if(within(t.receivedAt))row.emailTicketsReceived++;if(open)row.emailTicketsOpen++;}}}
  const resolutions=t.resolutions.filter(r=>within(r.at)&&(!input.operatorId||r.userId===input.operatorId)).sort((a,b)=>stamp(a.at)-stamp(b.at));if(!resolutions.length&&within(t.resolvedAt)&&(!input.operatorId||(t.resolvedById||t.assignedToId)===input.operatorId))resolutions.push({at:t.resolvedAt!,userId:t.resolvedById||t.assignedToId});
  if(resolutions.length&&(wa||financial)){
   const actor=resolutions.at(-1)!.userId,rows=actor?pair(client.id,actor,operators.get(actor)?.name||t.assignee||"Colaborador"):[client];
   for(const row of rows)row[wa?"whatsappResolved":"emailTicketsResolved"]++;
  }
 }
 for(const e of input.extras){const c=clients.get(e.clientId);if(c)for(const key of ["imports","onboardingOpen","auditOpen","obligationsPending"] as const)c[key]+=e[key]||0;}
 const finish=(row:Metrics)=>{row.totalSeconds=row.taskSeconds+row.serviceSeconds;return row;};
 for(const c of clients.values()){finish(c);for(const p of c.operators.values())finish(p);}for(const p of operators.values())finish(p);
 const rawRows=[...clients.values()].map(c=>({...c,operators:[...c.operators.values()].map(({clientIds,...p})=>({...p,clients:new Set([...clientIds].map(clientViewId)).size})).sort((a,b)=>b.totalSeconds-a.totalSeconds)}));
 const rows=groupClientRows(rawRows,c=>c).map(group=>{
  const metrics=empty(),participants=new Map<string,Omit<Operator,"clientIds">&{clients:number}>();
  for(const unit of group.rows){
   for(const key of Object.keys(metrics) as Array<keyof Metrics>)metrics[key]+=unit[key];
   for(const person of unit.operators){
    let row=participants.get(person.id);
    if(!row){row={id:person.id,name:person.name,...empty(),clients:1};participants.set(person.id,row);}
    for(const key of Object.keys(metrics) as Array<keyof Metrics>)row[key]+=person[key];
   }
  }
  return {...group.rows[0],...metrics,id:group.id,name:group.name,
   active:group.rows.some(c=>c.active),team:[...new Set(group.rows.map(c=>c.team).filter(Boolean))].join(" / ")||null,
   operators:[...participants.values()].sort((a,b)=>b.totalSeconds-a.totalSeconds),
   units:group.rows.map(({operators:unitOperators,...unit})=>({...unit,collaborators:unitOperators.length}))};
 });
 const total=empty();for(const row of rows)for(const key of Object.keys(total) as Array<keyof Metrics>)total[key]+=row[key];
 for(const row of rows)row.share=total.totalSeconds?row.totalSeconds/total.totalSeconds*100:0;
 return {period:{from:period.from,to:period.to},generatedAt:now.toISOString(),summary:total,clients:rows.sort((a,b)=>b.totalSeconds-a.totalSeconds||a.name.localeCompare(b.name,"pt-BR")),operators:[...operators.values()].map(({clientIds,...p})=>({...p,clients:new Set([...clientIds].map(clientViewId)).size})).sort((a,b)=>b.totalSeconds-a.totalSeconds)};
}
export type ClientDemand=ReturnType<typeof buildClientDemand>;
export function clientDemandCSV(data:ClientDemand){
 const rows=[["Cliente","Equipe","Período inicial","Período final","Tempo de tarefas","Chamados WhatsApp em aberto agora","E-mails recebidos no período","Tempo adicional de atendimento","Tempo total","Chamados WhatsApp resolvidos no período","Tickets de e-mail resolvidos no período"],...data.clients.map(c=>[c.name,c.team||"",data.period.from,data.period.to,demandTime(c.taskSeconds),c.whatsappOpen,c.emailReceived,demandTime(c.serviceSeconds),demandTime(c.totalSeconds),c.whatsappResolved,c.emailTicketsResolved])];
 return "\uFEFF"+rows.map(row=>row.map(raw=>{let value=String(raw);if(/^[=+\-@\t\r]/.test(value))value="'"+value;return '"'+value.replaceAll('"','""')+'"';}).join(";")).join("\r\n");
}
