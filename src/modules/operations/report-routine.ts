import type {RoutineEdit} from "./edit-model";
const normalize=(value:string)=>value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
export type ReportCluster="A"|"B"|"C";
export const REPORT_POLICY="CLUSTER_MONTHLY_V1";
export const reportDeadlineDay={A:5,B:6,C:7} as const;
export function reportRoutine(name:string){const n=normalize(name||"");return /envi[oa]/.test(n)&&n.includes("relatorio");}
export function validReportCluster(value:unknown):value is ReportCluster{return value==="A"||value==="B"||value==="C";}
export function reportRoutineSchedule(cluster:ReportCluster,anchor:string,dueTime="18:00"):Pick<RoutineEdit,"recurrenceType"|"recurrenceData">{
 return {recurrenceType:"MONTHLY",recurrenceData:{startDate:anchor.slice(0,7)+"-01",endDate:null,dueTime,interval:1,dailyMode:"BUSINESS_DAYS",weekdays:[],monthDays:[reportDeadlineDay[cluster]],holidayBehavior:"NEXT_BUSINESS_DAY",reportCluster:cluster,reportPolicy:REPORT_POLICY}};
}
type Audit={clientId:string;responsibleId:string|null;recurrenceType?:string;recurrenceData?:unknown;process:{name:string}};
export function fortnightAudit(routine:Pick<Audit,"process"|"recurrenceType"|"recurrenceData">){
 const name=normalize(routine.process.name),data=(routine.recurrenceData||{}) as {interval?:number;monthDays?:unknown[]};
 return name.includes("auditor")&&!name.includes("contrat")&&(name.includes("quinzen")||routine.recurrenceType==="DAILY"&&Number(data.interval)===15||routine.recurrenceType==="WEEKLY"&&Number(data.interval)===2||routine.recurrenceType==="MONTHLY"&&data.monthDays?.length===2);
}
export function fortnightAuditOwner(routines:Audit[],clientId:string){
 const owners=[...new Set(routines.filter(r=>r.clientId===clientId&&fortnightAudit(r)).map(r=>r.responsibleId).filter((id):id is string=>Boolean(id)))];
 if(owners.length>1)throw new Error("Há responsáveis diferentes na auditoria quinzenal deste cliente. Selecione o responsável do envio ou unifique as auditorias.");
 return owners[0]||null;
}
