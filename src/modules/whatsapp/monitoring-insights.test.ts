import {expect,it} from "vitest";
import {liveTicketRisk,monitoringInsights,urgencyTerms,type InsightTicket,type LiveMonitoringTicket} from "./monitoring-insights";
const now=new Date("2026-11-16T15:00:00Z"),start=new Date("2026-11-16T13:00:00Z");
const live:LiveMonitoringTicket={id:"a",contact:"Pessoa",clientId:"cl",client:"Cliente",assigneeId:null,assignee:"Na fila",status:"NEW",receivedAt:start,assignedAt:null,firstResponseAt:null,pendingSince:start,lastMessageAt:now,lastMessageId:"msg",pendingText:"Preciso disso URGENTÍSSIMO, importante para hoje"};
const ticket:InsightTicket={id:"a",status:"RESOLVED",routingArea:"ACCOUNTS_PAYABLE",whatsappDepartmentName:null,receivedAt:start,assignedAt:new Date("2026-11-16T13:10:00Z"),firstResponseAt:new Date("2026-11-16T13:20:00Z"),resolvedAt:new Date("2026-11-16T14:00:00Z"),client:{id:"cl",name:"Cliente"},assignedTo:{id:"op",name:"Operador",email:"op@example.test"},messages:[{direction:"INBOUND",receivedAt:start,textBody:"URGENTE, preciso pagar o boleto com PIX"},{direction:"OUTBOUND",receivedAt:now,textBody:"Verificando",deliveryStatus:"failed"}]};
it("recognizes urgency variations and suppresses obvious negations",()=>{expect(urgencyTerms("URGENTES importantes urgências PRIORIDADE")).toEqual(["urgentes","importantes","urgencias","prioridade"]);expect(urgencyTerms("não é urgente, não é importante")).toEqual([]);});
it("uses the start of the pending burst for risk and does not restart it when a new message arrives",()=>{const row=liveTicketRisk(live,now);expect(row.waitingMinutes).toBe(120);expect(row.queueMinutes).toBe(120);expect(row.severity).toBe("CRITICAL");expect(row.terms).toContain("urgentissimo");expect(liveTicketRisk({...live,pendingSince:null,assigneeId:"op"},now).severity).toBe("OK");});
it("calculates actual elapsed queue, response and full resolution and counts documented send failures",()=>{const data=monitoringInsights([ticket],[live],now);expect(data.averageResolutionMinutes).toBe(60);expect(data.sla.queue).toEqual({met:1,breached:0,pending:0});expect(data.sla.response.met).toBe(1);expect(data.sla.resolution.met).toBe(1);expect(data.failedMessages).toBe(1);expect(data.demands).toContainEqual({label:"Pagamentos e PIX",value:1});expect(data.bottlenecks[0]).toMatchObject({name:"Contas a pagar",averageQueueMinutes:10,averageResolutionMinutes:60,failedMessages:1});});
it("uses Brasilia dates across UTC midnight for weekday and day-of-month patterns",()=>{const data=monitoringInsights([{...ticket,receivedAt:new Date("2026-11-16T01:00:00Z")}],[],now);expect(data.weekdays[0].conversations).toBe(1);expect(data.monthDays[14].conversations).toBe(1);expect(data.monthDays[15].conversations).toBe(0);});
it("separates unobserved SLA from current overdue calls and does not infer satisfaction",()=>{const data=monitoringInsights([{...ticket,status:"NEW",assignedAt:null,firstResponseAt:null,resolvedAt:null}],[],now);expect(data.sla.queue.breached).toBe(1);expect(data.sla.response.breached).toBe(1);expect(data.sla.resolution.pending).toBe(1);expect(data.averageResolutionMinutes).toBe(0);expect(monitoringInsights([],[],now).demands).toEqual([]);});
it("resets old test wait and urgency without changing message or call dates",()=>{
 const old={...live,receivedAt:new Date("2026-11-10T00:00:00Z"),pendingSince:new Date("2026-11-10T00:00:00Z"),lastOperationalMessageAt:start,attentionStartedAt:now};
 const risk=liveTicketRisk(old,now);expect(risk).toMatchObject({waitingMinutes:0,queueMinutes:0,terms:[],reasons:[],severity:"OK"});expect(monitoringInsights([], [old],now).risks).toEqual([]);
 const later=new Date(+now+31*60000);expect(liveTicketRisk(old,later)).toMatchObject({waitingMinutes:31,queueMinutes:31});expect(old.pendingSince.toISOString()).toBe("2026-11-10T00:00:00.000Z");
});
it("recognizes a new urgency signal after the reset",()=>{expect(liveTicketRisk({...live,attentionStartedAt:start,lastOperationalMessageAt:now},now).terms).toContain("urgentissimo");});
it("separates live queue average, longest and SLA count from assigned calls and historical totals",()=>{
 const data=monitoringInsights([ticket],[{...live,pendingText:"",receivedAt:new Date(+now-10*60000)},{...live,id:"b",pendingText:"",receivedAt:new Date(+now-30*60000)},{...live,id:"c",assigneeId:"op",receivedAt:new Date(+now-999*60000)}],now);
 expect(data.currentQueue).toEqual({count:2,averageMinutes:20,longestMinutes:30,overSla:1});expect(data.averageResolutionMinutes).toBe(60);expect(monitoringInsights([],[],now).currentQueue).toEqual({count:0,averageMinutes:0,longestMinutes:0,overSla:0});
});

it('defers only nonworking arrivals and keeps Friday backlog running throughout the weekend',()=>{
 const date=new Date('2026-12-07T11:45Z'),fri=new Date('2026-12-04T20:30Z'),sat=new Date('2026-12-05T15:00Z');
 const friday={...live,id:'fri',receivedAt:fri,pendingSince:fri,pendingText:''},saturday={...live,id:'sat',receivedAt:sat,pendingSince:sat,pendingText:''};
 expect(liveTicketRisk(friday,date).waitingMinutes).toBe(3795);expect(liveTicketRisk(saturday,date).waitingMinutes).toBe(15);
 expect(liveTicketRisk(saturday,new Date('2026-12-07T11:29Z'))).toMatchObject({waitingMinutes:0,queueMinutes:0,severity:'OK'});
 const data=monitoringInsights([{...ticket,receivedAt:sat,assignedAt:date,firstResponseAt:date,resolvedAt:date}],[friday,saturday],date);
 expect(data.sla.response.met).toBe(1);expect(data.averageResolutionMinutes).toBe(15);expect(data.currentQueue).toMatchObject({count:2,averageMinutes:1905,longestMinutes:3795});
});
