import {groupClientRows} from "@/modules/clients/groups";
export type AuditPerson={id:string;name:string};
export type AuditOccurrence={id:string;scheduledDay:string;dueAt:string|null;status:string;responsible:AuditPerson|null};
export type AuditPortfolioClient={id:string;name:string;document:string|null;team:string|null;leaderId:string|null;connected:boolean;routines:Array<{id:string;label:string;responsible:AuditPerson|null}>;occurrences:AuditOccurrence[]};
export type PortfolioFinding={id:string;severity:string;status:string;ruleCode:string|null;operator:AuditPerson|null;dueAt:string|null;sentAt:string|null;completedAt:string|null;validatedAt:string|null};
export type PortfolioAudit={id:string;clientId:string;status:string;createdAt:string;completedAt:string|null;periodStart:string|null;periodEnd:string|null;supervisor:AuditPerson;recordCount:number|null;activityId:string|null;source:string;findings:PortfolioFinding[];batchId?:string|null;batchCreatedAt?:string|null;analysisComplete?:boolean|null;testMode?:boolean};
export type AuditPortfolioData={canSupervise:boolean;restricted:boolean;userId:string;organizationId:string;defaultTeam:string;month:string;today:string;clients:AuditPortfolioClient[];audits:PortfolioAudit[]};
export const CLOSED_FINDINGS=new Set(["VALIDATED","DISMISSED"]);
export function auditCounts(audit?:PortfolioAudit|null){
 const findings=audit?.findings||[],active=findings.filter(f=>f.status!=="DISMISSED");
 return {critical:active.filter(f=>f.severity==="CRITICAL").length,attention:active.filter(f=>f.severity==="WARNING").length,improvement:active.filter(f=>!["CRITICAL","WARNING"].includes(f.severity)).length,total:active.length,operator:findings.filter(f=>["SENT","IN_PROGRESS","RETURNED"].includes(f.status)).length,validation:findings.filter(f=>f.status==="PENDING_VALIDATION").length,unassigned:findings.filter(f=>f.status==="IDENTIFIED").length,validated:findings.filter(f=>f.status==="VALIDATED").length,dismissed:findings.filter(f=>f.status==="DISMISSED").length};
}
export function auditOccurrence(client:AuditPortfolioClient,day:string,cycle:"current"|"previous"="current"){
 const rows=client.occurrences.filter(o=>o.status!=="DISREGARDED").sort((a,b)=>a.scheduledDay.localeCompare(b.scheduledDay)||a.id.localeCompare(b.id));
 const inMonth=rows.filter(o=>o.scheduledDay.slice(0,7)===day.slice(0,7)),before=inMonth.filter(o=>o.scheduledDay<=day),current=before.at(-1)||inMonth[0];
 return cycle==="previous"?(current?rows[rows.findIndex(o=>o.id===current.id)-1]:rows.filter(o=>o.scheduledDay<day.slice(0,7)+"-01").at(-1))||null:current||null;
}
export type PortfolioUnit={client:AuditPortfolioClient;occurrence:AuditOccurrence|null;latest:PortfolioAudit|null;current:PortfolioAudit|null};
export type PortfolioState="UNSCHEDULED"|"NOT_STARTED"|"LEGACY"|"PROCESSING"|"OPERATOR"|"VALIDATION"|"REVIEW"|"COMPLETED"|"PARTIAL";
export function unitState(unit:PortfolioUnit):PortfolioState{
 if(unit.current){if(unit.current.status==="COMPLETED")return "COMPLETED";if(unit.current.analysisComplete===false)return "PROCESSING";const count=auditCounts(unit.current);return count.validation?"VALIDATION":count.operator?"OPERATOR":"REVIEW";}
 if(unit.latest&&!unit.latest.activityId)return "LEGACY";
 return !unit.client.routines.length?"UNSCHEDULED":"NOT_STARTED";
}
export function portfolioRows(clients:AuditPortfolioClient[],audits:PortfolioAudit[],day:string,cycle:"current"|"previous"="current"){
 const byClient=new Map<string,PortfolioAudit[]>();
 for(const audit of audits){if(audit.testMode)continue;const rows=byClient.get(audit.clientId)||[];rows.push(audit);byClient.set(audit.clientId,rows);}
 const units=clients.map(client=>{
  const history=(byClient.get(client.id)||[]).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),occurrence=auditOccurrence(client,day,cycle);
  const current=history.find(a=>{
   if(a.activityId)return a.activityId===occurrence?.id;
   // Older batches have no saved activity link. Match their real creation
   // day to the routine cycle, never their financial period to a newer cycle.
   const reference=a.batchCreatedAt||a.createdAt;
   if(!a.batchId||!Number.isFinite(Date.parse(reference)))return false;
   const createdDay=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(reference));
   return occurrence?auditOccurrence(client,createdDay)?.id===occurrence.id:cycle==="current"&&createdDay.slice(0,7)===day.slice(0,7);
  })||null;
  return {client,occurrence,latest:history[0]||null,current} satisfies PortfolioUnit;
 });
 return groupClientRows(units,u=>u.client).map(group=>{
  const states=group.rows.map(unitState),current=group.rows.filter(u=>u.current).map(u=>u.current!),last=group.rows.map(u=>u.latest).filter((a):a is PortfolioAudit=>Boolean(a)),selected=current.length?current:last,analyzed=current.filter(a=>a.analysisComplete!==false);
  const counts=selected.map(auditCounts).reduce((sum,c)=>({critical:sum.critical+c.critical,attention:sum.attention+c.attention,improvement:sum.improvement+c.improvement,total:sum.total+c.total,operator:sum.operator+c.operator,validation:sum.validation+c.validation,unassigned:sum.unassigned+c.unassigned,validated:sum.validated+c.validated,dismissed:sum.dismissed+c.dismissed}),auditCounts());
  const state:PortfolioState=states.every(s=>s==="COMPLETED")?"COMPLETED":states.includes("VALIDATION")?"VALIDATION":states.includes("OPERATOR")?"OPERATOR":states.includes("PROCESSING")?"PROCESSING":states.includes("REVIEW")?"REVIEW":states.includes("COMPLETED")?"PARTIAL":states.includes("LEGACY")?"LEGACY":states.every(s=>s==="UNSCHEDULED")?"UNSCHEDULED":"NOT_STARTED";
  // Backlog is intentionally all accessible cycles, not the selected occurrence's result.
  const backlog=audits.filter(a=>!a.testMode&&group.clientIds.includes(a.clientId)).flatMap(a=>a.findings).filter(f=>!CLOSED_FINDINGS.has(f.status));
  const pendingOperator=backlog.filter(f=>["SENT","IN_PROGRESS","RETURNED"].includes(f.status)).length,pendingValidation=backlog.filter(f=>f.status==="PENDING_VALIDATION").length;
  const currentIds=new Set(current.map(a=>a.id)),previousPending=audits.filter(a=>!a.testMode&&group.clientIds.includes(a.clientId)&&!currentIds.has(a.id)).flatMap(a=>a.findings).filter(f=>!CLOSED_FINDINGS.has(f.status)).length;
  return {...group,units:group.rows,state,counts,currentCount:analyzed.length,backlog:{operator:pendingOperator,validation:pendingValidation,other:backlog.filter(f=>f.status==="IDENTIFIED").length,previous:previousPending},resultIsHistory:!current.length};
 }).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
}
export type AuditPortfolioRow=ReturnType<typeof portfolioRows>[number];
export function reportRecordCount(summary:unknown){
 const s=summary&&typeof summary==="object"?summary as Record<string,unknown>:{},m=s.metrics&&typeof s.metrics==="object"?s.metrics as Record<string,unknown>:{};
 const reading=s.sourceReading&&typeof s.sourceReading==="object"?s.sourceReading as Record<string,unknown>:{};
 const value=reading.rows??(s.source==="CONTA_AZUL_API"?m.currentItems:m.sourceTransactionCount??m.transactionCount??(s.source==="CONTA_AZUL_MOVEMENTS"?m.currentItems:undefined));
 return typeof value==="number"&&Number.isSafeInteger(value)&&value>=0?value:null;
}
export function auditProgrammingId(summary:unknown){
 const s=summary&&typeof summary==="object"?summary as Record<string,unknown>:{},p=s.programming&&typeof s.programming==="object"?s.programming as Record<string,unknown>:{};
 return typeof p.activityId==="string"?p.activityId:null;
}
export function auditBatchPortfolioFields(summary:unknown,status:string){
 const s=summary&&typeof summary==="object"?summary as Record<string,unknown>:{},batch=s.batch&&typeof s.batch==="object"&&!Array.isArray(s.batch)?s.batch as Record<string,unknown>:{};
 const batchId=typeof batch.id==="string"?batch.id:null;
 return {batchId,analysisComplete:typeof batch.aiComplete==="boolean"?batch.aiComplete:batchId?["ANALYZED","COMPLETED"].includes(status):null,testMode:batch.testMode===true};
}
export const AUDIT_PATTERN_LABELS:Record<string,string>={COMPETENCE:"Competência",CATEGORY:"Categoria",DUPLICATE:"Possível duplicidade",MISSING:"Recorrência não localizada",VARIATION:"Variação de valores",OVERDUE:"Títulos vencidos",BALANCE:"Saldos e contas transitórias",CHECKLIST:"Checklist",OTHER:"Outros apontamentos"};
export function auditPattern(code:string|null){const c=code||"";return c.startsWith("CHECKLIST:")?"CHECKLIST":c.includes("COMPETENCE")?"COMPETENCE":c.includes("CATEGORY")?"CATEGORY":c.includes("DUPLICATE")?"DUPLICATE":c.includes("MISSING")?"MISSING":c.includes("VARIATION")?"VARIATION":c.includes("OVERDUE")?"OVERDUE":/BALANCE|TRANSITORY|REPORT_PERIOD/.test(c)?"BALANCE":"OTHER";}
export function auditMetrics(audits:PortfolioAudit[],now=new Date()){
 const findings=audits.flatMap(a=>a.findings),active=findings.filter(f=>f.status!=="DISMISSED"),covered=audits.filter(a=>a.recordCount!==null&&a.recordCount>0),records=covered.reduce((sum,a)=>sum+a.recordCount!,0),scored=covered.flatMap(a=>a.findings).filter(f=>f.status!=="DISMISSED").length;
 const corrected=findings.filter(f=>["PENDING_VALIDATION","VALIDATED"].includes(f.status)&&f.sentAt&&f.completedAt&&+new Date(f.completedAt)>=+new Date(f.sentAt)),onTime=corrected.filter(f=>f.dueAt&&+new Date(f.completedAt!)<=+new Date(f.dueAt));
 const dated=corrected.filter(f=>f.dueAt),average=corrected.length?corrected.reduce((sum,f)=>sum+(+new Date(f.completedAt!)-+new Date(f.sentAt!)),0)/corrected.length/86400000:null;
 const patterns=Object.entries(AUDIT_PATTERN_LABELS).map(([key,label])=>({key,label,count:active.filter(f=>auditPattern(f.ruleCode)===key).length})).filter(p=>p.count).sort((a,b)=>b.count-a.count);
 return {audits:audits.length,completed:audits.filter(a=>a.status==="COMPLETED").length,critical:active.filter(f=>f.severity==="CRITICAL").length,operator:active.filter(f=>["SENT","IN_PROGRESS","RETURNED"].includes(f.status)).length,validation:active.filter(f=>f.status==="PENDING_VALIDATION").length,overdue:active.filter(f=>!CLOSED_FINDINGS.has(f.status)&&f.dueAt&&+new Date(f.dueAt)<+now).length,records,coveredAudits:covered.length,totalPoints:active.length,rate:records?scored/records*1000:null,correctedCount:corrected.length,datedCount:dated.length,onTimePercent:dated.length?onTime.length/dated.length*100:null,averageCorrectionDays:average,patterns};
}
