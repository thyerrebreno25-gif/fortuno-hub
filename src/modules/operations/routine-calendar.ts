import {nextOperationBusinessDay,previousOperationBusinessDay,operationOccurrenceDay} from "./business-days";

type CalendarData={interval?:unknown;monthDays?:unknown;standardPolicy?:unknown;reportPolicy?:unknown};
export function previousBusinessRoutine(type:string,data?:CalendarData|null){
 return type==="ONCE"||["MONTHLY","CUSTOM"].includes(type)&&Array.isArray(data?.monthDays)&&data.monthDays.length>0&&!data.standardPolicy&&!data.reportPolicy;
}
/** The policy follows the cadence, including routines saved before this rule. */
export function nextBusinessRoutine(type:string,data?:CalendarData|null){
 return !previousBusinessRoutine(type,data)&&(type==="MONTHLY"||type==="DAILY"&&Number(data?.interval)===15||type==="WEEKLY"&&Number(data?.interval)===2);
}
export function routineHolidayBehavior(type:string,data?:CalendarData|null){
 return nextBusinessRoutine(type,data)?"NEXT_BUSINESS_DAY" as const:"PREVIOUS_BUSINESS_DAY" as const;
}
export function routineOccurrenceDay(type:string,data:CalendarData|null|undefined,day:string,holidays:Set<string>){
 if(previousBusinessRoutine(type,data))return previousOperationBusinessDay(day,holidays);
 return nextBusinessRoutine(type,data)?nextOperationBusinessDay(day,holidays):operationOccurrenceDay(day,holidays);
}
export function routineCalendarDescription(type:string,data?:CalendarData|null){
 if(previousBusinessRoutine(type,data))return "Datas específicas em sábado, domingo ou feriado são antecipadas para o dia útil anterior.";
 return nextBusinessRoutine(type,data)
  ?"Ocorrências em sábado, domingo ou feriado passam para o próximo dia útil. A referência das próximas ocorrências é mantida."
  :"Sábados e domingos não geram atividades nem antecipações. Apenas feriados em dias de semana são antecipados para o dia útil anterior.";
}
