import {serviceCalendar} from "@/modules/whatsapp/business-clock-server";
import {defaultServiceCalendar} from "@/modules/whatsapp/business-clock";
import {businessMinutesSql} from "@/modules/whatsapp/business-clock-sql";
import "server-only";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {buildOperatorWorkload} from "@/modules/operations/workload";
import {analyticsPeriod} from "@/modules/operations/analytics";
import {operationToday} from "@/modules/operations/activity-deadline";
import {liveMonitoringTickets} from "@/modules/whatsapp/monitoring-live";
import {liveTicketRisk} from "@/modules/whatsapp/monitoring-insights";
import {operationStartedAt} from "@/modules/whatsapp/operation-start";
import {executiveQueries} from "./loading";
import {executiveActivityScope,executivePeriod} from "./model";
import {financialBriefing,satisfactionBriefing,type ExecutiveBriefing,type FinancialRow} from "./briefing";
import type {ExecutiveData} from "./types";
import type {ExecutiveScope} from "./server";

export async function executiveBriefing(org:string,data:ExecutiveData,scope:ExecutiveScope,dailyAllowed:boolean,recipient:string|null,phone:string|null,now=new Date()):Promise<ExecutiveBriefing>{
 const calendar=scope.whatsapp?await serviceCalendar(org):defaultServiceCalendar;
 const period=executivePeriod(data.period.key,now),{start,end,from,to}=period;
 const prior=new Date(now.getTime()-14*86400000),surveyStart=start<prior?start:prior;
 const dailyWhere=Prisma.sql`m."organizationId"=${org} AND m."deletedAt" IS NULL AND m.status<>'CANCELLED' AND m.type IN ('Daily','Semanal de squad') AND m."startsAt"<${end} AND a."createdAt"<${end}`;
 const [activities,times,dailyRows,dailyAttention,surveys,sectors,financial]=await executiveQueries([
  ()=>scope.operations?prisma.operationActivity.findMany({where:{organizationId:org,deletedAt:null,...executiveActivityScope(from,to)},select:{id:true,title:true,status:true,scheduledDate:true,createdAt:true,dueAt:true,completedAt:true,responsibleId:true,team:true,subjectToFine:true,clientCluster:true,client:{select:{id:true,name:true,cluster:true}},process:{select:{id:true,name:true}},responsible:{select:{id:true,name:true,email:true}}},take:20001}):[],
  ()=>scope.operations?prisma.$queryRaw<Array<{id:string;seconds:number;entries:bigint}>>(Prisma.sql`SELECT e."userId" AS id,SUM(CASE WHEN e."endedAt" IS NULL THEN GREATEST(0,EXTRACT(EPOCH FROM (LEAST(${now}::timestamp,${end}::timestamp)-e."startedAt"))) ELSE e.seconds END)::float8 AS seconds,COUNT(*) AS entries FROM "OperationTimeEntry" e JOIN "OperationActivity" a ON a.id=e."activityId" WHERE a."organizationId"=${org} AND a."deletedAt" IS NULL AND e."startedAt">=${start} AND e."startedAt"<${end} GROUP BY e."userId"`):[],
  ()=>dailyAllowed?prisma.$queryRaw<Array<{id:string;open:bigint;overdue:bigint;completed:bigint}>>(Prisma.sql`SELECT a."responsibleId" AS id,COUNT(*) FILTER(WHERE a."completedAt" IS NULL AND a."dueAt"<${end}) AS open,COUNT(*) FILTER(WHERE a."completedAt" IS NULL AND a."dueAt"<${now}) AS overdue,COUNT(*) FILTER(WHERE a."completedAt">=${start} AND a."completedAt"<${end}) AS completed FROM "MeetingActionItem" a JOIN "TeamMeeting" m ON m.id=a."meetingId" WHERE ${dailyWhere} GROUP BY a."responsibleId"`):[],
  ()=>dailyAllowed?prisma.$queryRaw<Array<{id:string;title:string;responsible:string;dueAt:Date}>>(Prisma.sql`SELECT a.id,a.title,COALESCE(u.name,u.email) AS responsible,a."dueAt" FROM "MeetingActionItem" a JOIN "TeamMeeting" m ON m.id=a."meetingId" JOIN "User" u ON u.id=a."responsibleId" WHERE ${dailyWhere} AND a."completedAt" IS NULL AND a."dueAt"<${now} ORDER BY a."dueAt",a.id LIMIT 30`):[],
  ()=>scope.whatsapp&&recipient?prisma.$queryRaw<Array<{operatorId:string;day:string;total:number;count:bigint}>>(Prisma.sql`SELECT "operatorId",to_char("answeredAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS day,SUM(score) AS total,COUNT(*) AS count FROM "WhatsAppSurvey" WHERE "organizationId"=${org} AND "accountRecipient"=${recipient} AND status='ANSWERED' AND score BETWEEN 1 AND 5 AND "answeredAt">=${surveyStart} AND "answeredAt"<=${now} GROUP BY "operatorId",day`):[],
  ()=>scope.whatsapp&&recipient?prisma.$queryRaw<Array<{name:string;open:bigint;received:bigint;resolved:bigint;averageMinutes:number|null}>>(Prisma.sql`SELECT COALESCE(d.name,CASE t."routingArea"::text WHEN 'ACCOUNTS_PAYABLE' THEN 'Contas a pagar' WHEN 'ACCOUNTS_RECEIVABLE' THEN 'Contas a receber' ELSE 'Atendimento geral' END) AS name,COUNT(*) FILTER(WHERE t.status NOT IN ('RESOLVED','SPAM')) AS open,COUNT(*) FILTER(WHERE t."receivedAt">=${start} AND t."receivedAt"<${end}) AS received,COUNT(*) FILTER(WHERE t.status='RESOLVED' AND t."resolvedAt">=${start} AND t."resolvedAt"<${end}) AS resolved,AVG(${businessMinutesSql(Prisma.sql`t."receivedAt"`,Prisma.sql`t."resolvedAt"`,calendar)}) FILTER(WHERE t.status='RESOLVED' AND t."resolvedAt">=${start} AND t."resolvedAt"<${end} AND t."resolvedAt">=t."receivedAt")::float8 AS "averageMinutes" FROM "ServiceTicket" t LEFT JOIN "WhatsAppDepartment" d ON d.id=t."whatsappDepartmentId" AND d."organizationId"=t."organizationId" WHERE t."organizationId"=${org} AND t.source='WHATSAPP_API' AND t."recipientEmail"=${recipient} AND t."mergedIntoId" IS NULL AND NOT t."isSpam" AND t.status<>'SPAM' AND EXISTS(SELECT 1 FROM "ServiceMessage" m WHERE m."ticketId"=t.id AND m.direction='INBOUND' AND m."providerMetadata"->>'historical'='false') GROUP BY 1 ORDER BY open DESC,name`):[],
  ()=>financialRows(org,start,end,scope),
 ]);
 const coverage:string[]=[];
 if(activities.length>20000)coverage.push("Cartões de tarefas indisponíveis: selecione um período menor para consultar mais de 20 mil atividades.");
 const workload=activities.length>20000?[]:buildOperatorWorkload(activities.map(a=>!a.scheduledDate&&a.dueAt?{...a,scheduledDate:new Date(operationToday(a.dueAt)+"T00:00:00Z")}:a),data.operators.map(p=>({id:p.id,name:p.name,email:""})),analyticsPeriod(from,to),now);
 for(const row of workload)delete row.previews;
 const baseline=scope.whatsapp&&recipient&&phone?await operationStartedAt(org,recipient):null;
 const live=scope.whatsapp&&recipient&&phone?await liveMonitoringTickets(org,recipient,phone,baseline):[];
 if(live.length>1000)coverage.push("Atenção e fila exibem os primeiros mil atendimentos; confira o monitoramento para detalhar.");
 const risks=live.slice(0,1000).map(ticket=>liveTicketRisk(ticket,now,calendar)).filter(row=>row.reasons.length||row.waitingMinutes>0).sort((a,b)=>Number(b.severity==="CRITICAL")-Number(a.severity==="CRITICAL")||b.waitingMinutes-a.waitingMinutes);
 const queue=live.filter(t=>!t.assigneeId).map(t=>liveTicketRisk(t,now,calendar).queueMinutes);
 const byUser=dailyRows.map(r=>({id:r.id,open:Number(r.open),overdue:Number(r.overdue),completed:Number(r.completed)}));
 return {workload,time:{seconds:times.reduce((s,r)=>s+Number(r.seconds),0),entries:times.reduce((s,r)=>s+Number(r.entries),0),byUser:times.map(r=>({id:r.id,seconds:Number(r.seconds),entries:Number(r.entries)}))},daily:{open:byUser.reduce((s,r)=>s+r.open,0),overdue:byUser.reduce((s,r)=>s+r.overdue,0),completed:byUser.reduce((s,r)=>s+r.completed,0),byUser,attention:dailyAttention.map(r=>({...r,dueAt:new Date(r.dueAt).toISOString()}))},satisfaction:satisfactionBriefing(surveys,from,to,now),attentionTotal:risks.length,attention:risks.slice(0,30).map(({id,contact,client,assignee,waitingMinutes,severity,reasons})=>({id,contact,client,assignee,waitingMinutes,severity,reasons})),queue:{count:queue.length,averageMinutes:queue.length?Math.round(queue.reduce((s,n)=>s+n,0)/queue.length):0,longestMinutes:Math.max(0,...queue)},sectors:sectors.map(r=>({...r,open:Number(r.open),received:Number(r.received),resolved:Number(r.resolved),averageMinutes:r.averageMinutes===null?null:Number(r.averageMinutes)})),finance:financialBriefing(financial),coverage};
}

async function financialRows(org:string,start:Date,end:Date,scope:ExecutiveScope){
 const pieces:Prisma.Sql[]=[];
 if(scope.finance)pieces.push(Prisma.sql`SELECT 'IMPORT' AS stage,i."createdAt" AS at,i."clientId",i."userId",i.module::text AS origin,ABS(COALESCE(i."parsedTotal",i."expectedTotal",0)) AS amount FROM "ImportJob" i WHERE i."organizationId"=${org}`);
 if(scope.finance||scope.whatsapp)pieces.push(Prisma.sql`SELECT 'SEND',COALESCE(NULLIF(l.metadata->>'creationConfirmedAt','')::timestamp,l."updatedAt"),e."clientId",e."createdById",e.module::text,ABS(l.amount) FROM "ContaAzulFinancialExportLine" l JOIN "ContaAzulFinancialExport" e ON e.id=l."exportId" WHERE e."organizationId"=${org} AND (l.status='SETTLED' OR NULLIF(l.metadata->>'creationConfirmedAt','') IS NOT NULL) AND (${scope.finance} OR e.module::text='WHATSAPP')`);
 if(scope.purchase){pieces.push(Prisma.sql`SELECT 'IMPORT',"createdAt","clientId","createdById",'Nota de compra',ABS("totalInvoice") FROM "PurchaseInvoice" WHERE "organizationId"=${org} AND source='XML_UPLOAD'`);pieces.push(Prisma.sql`SELECT 'SEND',"sentAt","clientId","createdById",'Nota de compra',ABS("totalInvoice") FROM "PurchaseInvoice" WHERE "organizationId"=${org} AND source='XML_UPLOAD' AND status='SENT' AND "sentAt" IS NOT NULL`);}
 const kinds=[...(scope.investment?["INVESTMENT"]:[]),...(scope.contract?["CONTRACT"]:[])];
 if(kinds.length){
  pieces.push(Prisma.sql`SELECT 'IMPORT',r."createdAt",r."clientId",r."userId",r.kind,CASE WHEN jsonb_typeof(r.data->'totalCents')='number' THEN (r.data->>'totalCents')::numeric/100 ELSE COALESCE((SELECT SUM((x->>'amountCents')::numeric)/100 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.data->'rows')='array' THEN r.data->'rows' ELSE '[]'::jsonb END) x WHERE jsonb_typeof(x->'amountCents')='number'),0) END FROM "DocumentImportReview" r WHERE r."organizationId"=${org} AND r.kind IN (${Prisma.join(kinds)})`);
  pieces.push(Prisma.sql`SELECT 'SEND',d."updatedAt",d."clientId",r."userId",r.kind,CASE WHEN jsonb_typeof(d.payload->'review'->'totalCents')='number' THEN (d.payload->'review'->>'totalCents')::numeric/100 ELSE COALESCE((SELECT SUM((x->>'amountCents')::numeric)/100 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.payload->'review'->'rows')='array' THEN d.payload->'review'->'rows' ELSE '[]'::jsonb END) x WHERE x->>'key'=d."rowKey" AND jsonb_typeof(x->'amountCents')='number'),0) END FROM "DocumentImportDelivery" d JOIN "DocumentImportReview" r ON r.id=d."reviewId" WHERE d."organizationId"=${org} AND r."organizationId"=${org} AND r.kind IN (${Prisma.join(kinds)}) AND d.status='SENT'`);
 }
 if(!pieces.length)return [];
 return prisma.$queryRaw<FinancialRow[]>(Prisma.sql`WITH briefing_money(stage,at,"clientId","userId",origin,amount) AS (${Prisma.join(pieces,' UNION ALL ')}) SELECT stage,to_char(at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS day,r."clientId",c.name AS "clientName",r."userId",u.name AS "userName",origin,SUM(amount)::float8 AS amount,COUNT(*) AS count FROM briefing_money r LEFT JOIN "Client" c ON c.id=r."clientId" AND c."organizationId"=${org} LEFT JOIN "User" u ON u.id=r."userId" WHERE at>=${start} AND at<${end} GROUP BY stage,day,r."clientId",c.name,r."userId",u.name,origin`);
}
