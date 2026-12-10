import type {Stage} from './project-types';
import {operationBusinessDay,nextOperationBusinessDay} from '@/modules/operations/business-days';
import {shiftCalendarDay} from '@/modules/operations/holiday-calendar';
/** The release date is day zero; count complete working days after release. */
export function stageDeadline(releasedDay:string,days:number,holidays=new Set<string>()){
 if(!Number.isInteger(days)||days<1||days>365)throw Error('Informe de 1 a 365 dias úteis por etapa.');
 let day=releasedDay,remaining=days;
 while(remaining){day=shiftCalendarDay(day,1);if(operationBusinessDay(day,holidays))remaining--;}
 return day;
}
export function planStageDeadlines(stages:Stage[],days:Record<string,number>,start:string,holidays:Set<string>){
 if(Object.keys(days).length!==stages.length||stages.some(stage=>!Object.hasOwn(days,stage.id)))throw Error('Defina o prazo de todas as etapas deste processo.');
 let previous=nextOperationBusinessDay(start,holidays);
 return stages.map((stage,index)=>{const due=stageDeadline(previous,days[stage.id],holidays),plannedStart=previous;previous=due;return {...stage,durationBusinessDays:days[stage.id],plannedStart,plannedDue:due,...(index===0?{releasedOn:plannedStart,dueOn:due}:{})};});
}
export function releaseNextStage(stages:Stage[],completedIndex:number,now:Date,holidays:Set<string>){
 const stage=stages[completedIndex+1];if(!stage?.durationBusinessDays)return;
 const day=now.toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
 stage.releasedOn=day;stage.dueOn=stageDeadline(day,stage.durationBusinessDays,holidays);
}
