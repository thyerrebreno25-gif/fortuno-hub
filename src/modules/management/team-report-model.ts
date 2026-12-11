
import type {OperatorDayReport} from "./operator-report-model";
import {reportSquad} from "./report-squads";
export const REPORT_TEAMS=["Elite do Fluxo","Força Tática Financeira"] as const;
export type ReportTeam=typeof REPORT_TEAMS[number];
export const isReportTeam=(value:unknown):value is ReportTeam=>REPORT_TEAMS.includes(value as ReportTeam);
/** New payload: never carry global totals, feedbacks, client lists or other teams. */
export function teamReportSnapshot(report:OperatorDayReport,team:ReportTeam):OperatorDayReport{
 if(!isReportTeam(team))throw Error("Equipe inválida.");
 const rows=report.rows.filter(row=>reportSquad(row.squad)===team).map(row=>({...row,avatar:null,leader:null,squad:team}));
 const sum=(key:"open"|"received"|"resolved")=>rows.reduce((n,row)=>n+(row.emailTickets?.[key]||0),0);
 return {day:report.day,generatedAt:report.generatedAt,kind:"SERVICE",middayCutoffAt:report.middayCutoffAt,scope:team,
  available:{operations:report.available.operations,daily:report.available.daily,whatsapp:report.available.whatsapp,email:report.available.email,meetings:false},
  warnings:[],rows,emailTickets:report.available.email?{open:sum("open"),received:sum("received"),resolved:sum("resolved"),unassigned:0,byPerson:[]}:undefined};
}
export const teamReportMessage=(team:ReportTeam,day:string)=>`Boa tarde, ${team}!\n\nResumo das 13h · ${day.split("-").reverse().join("/")}\nAtividades, atendimento e pontos de atenção do time. Meta: 50% das atividades do dia concluídas até as 13h.\n\nFortuno Hub`;
