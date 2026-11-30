import {nationalOperationHolidays} from "./holiday-calendar";
// National holidays plus the organization's state/local calendar (OperationHoliday).
// https://www.gov.br/hubrasil/pt-br/acesso-a-informacao/boletim-de-servico/sede/2026/boletim-de-servico-no-2294-20-05-2026
const holidayCache=new Map<number,Set<string>>();
function nationalDates(year:number){let dates=holidayCache.get(year);if(!dates){dates=new Set(nationalOperationHolidays(year).map(row=>row.date));holidayCache.set(year,dates);}return dates;}
export function operationBusinessDay(day:string,holidays:Set<string>){const weekday=new Date(day+"T12:00Z").getUTCDay();return weekday!==0&&weekday!==6&&!nationalDates(Number(day.slice(0,4))).has(day)&&!holidays.has(day);}
export function previousOperationBusinessDay(day:string,holidays:Set<string>){let candidate=day;for(let n=0;n<370;n++){if(operationBusinessDay(candidate,holidays))return candidate;const date=new Date(candidate+"T12:00Z");date.setUTCDate(date.getUTCDate()-1);candidate=date.toISOString().slice(0,10);}throw new Error("Calendário sem dia útil disponível.");}
export function nextOperationBusinessDay(day:string,holidays:Set<string>){let candidate=day;for(let n=0;n<370;n++){if(operationBusinessDay(candidate,holidays))return candidate;const date=new Date(candidate+"T12:00Z");date.setUTCDate(date.getUTCDate()+1);candidate=date.toISOString().slice(0,10);}throw new Error("Calendário sem dia útil disponível.");}
export function operationWeekend(day:string){return [0,6].includes(new Date(day+"T12:00Z").getUTCDay());}
/** Weekend occurrences do not exist; only weekday holidays can be anticipated. */
export function operationOccurrenceDay(day:string,holidays:Set<string>){return operationWeekend(day)?null:previousOperationBusinessDay(day,holidays);}
