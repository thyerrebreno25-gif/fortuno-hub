import {activityAtDayClose} from './operator-day-close';
export type MiddayCounts={scheduled:number;completed:number;ignored:number;unknown:number};
export const MIDDAY_TARGET_PERCENT=50;
export const middayCutoff=(day:string)=>new Date(day+'T13:00:00-03:00');
type Activity=Parameters<typeof activityAtDayClose>[0]&{createdAt?:Date};
export function middayCounts(activities:Activity[],people:string[],end:Date){
 const result=new Map(people.map(id=>[id,{scheduled:0,completed:0,ignored:0,unknown:0}]));
 for(const activity of activities){
  if(activity.createdAt&&activity.createdAt>=end)continue;
  const state=activityAtDayClose(activity,end),row=result.get(state.responsibleId||'');if(!row||state.status==='REMOVED')continue;
  row.scheduled++;if(state.status==='COMPLETED')row.completed++;else if(state.status==='DISREGARDED')row.ignored++;else if(state.status==='UNKNOWN')row.unknown++;
 }
 return result;
}
/** Aggregate actual counts, never averages of individual percentages. Unknown data never creates a false alert. */
export function middayProgress(rows:Array<MiddayCounts|null|undefined>,generatedAt:string,cutoffAt:string|null|undefined){
 const valid=Boolean(cutoffAt)&&rows.length>0&&rows.every(row=>row!=null),sum=(key:keyof MiddayCounts)=>rows.reduce((total,row)=>total+(row?.[key]||0),0);
 const planned=valid?Math.max(0,sum('scheduled')-sum('ignored')):null,completed=sum('completed'),unknown=sum('unknown');
 const percent=planned&&unknown===0?Math.min(100,100*completed/planned):null;
 const evaluated=Boolean(cutoffAt)&&+new Date(generatedAt)>=+new Date(cutoffAt!);
 return {planned,completed,unknown,percent,evaluated,alert:evaluated&&percent!==null&&completed*100<planned!*MIDDAY_TARGET_PERCENT,label:percent!==null?(Math.floor(percent*10)/10).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':planned===0?'Sem atividades':'Sem base'};
}
