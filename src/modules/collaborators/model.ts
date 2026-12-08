import {brazilDay,entryAllocation,type AnalyticsPeriod} from '@/modules/operations/analytics';
import {estimateRemaining,type EffortReference} from './effort';
import {nonWorkingCalendar} from '@/modules/operations/holiday-calendar';
import {activityDueDay,activityOverdue} from '@/modules/operations/activity-deadline';
export type CollaboratorTask={id:string;clientId?:string;processId?:string;process?:{name:string};workedSeconds?:number;title:string;status:string;responsibleId:string|null;department:string;scheduledDate:Date|string|null;dueAt:Date|string|null;completedAt:Date|string|null;createdAt:Date|string;blockedReason?:string|null;client:{name:string}};
export type CollaboratorPerson={id:string;name:string|null;email:string;avatar?:string|null;role?:string;departments?:string[]};
export type CollaboratorEntry={activityId?:string;userId:string;startedAt:Date|string;endedAt:Date|string|null;seconds:number;source?:string};
export function buildCollaboratorPanel(people:CollaboratorPerson[],activities:CollaboratorTask[],entries:CollaboratorEntry[],period:AnalyticsPeriod,now=new Date(),references:EffortReference[]=[]){
 const referenceIndex=new Map<string,EffortReference[]>();for(const reference of references){const key=reference.processId+':'+reference.department;referenceIndex.set(key,[...(referenceIndex.get(key)||[]),reference]);}
 const rows=people.map(person=>{
  const tasks=activities.filter(row=>row.responsibleId===person.id),open=tasks.filter(row=>!['COMPLETED','DISREGARDED'].includes(row.status)&&(!activityDueDay(row)||activityDueDay(row)!<=period.to));
  const planned=tasks.filter(row=>{const day=activityDueDay(row)||brazilDay(new Date(row.createdAt));return day>=period.from&&day<=period.to&&row.status!=='DISREGARDED';});
  const completed=tasks.filter(row=>row.status==='COMPLETED'&&row.completedAt&&new Date(row.completedAt)>=period.start&&new Date(row.completedAt)<period.end);
  const ownEntries=entries.filter(row=>row.userId===person.id),seconds=ownEntries.reduce((sum,row)=>sum+entryAllocation(row,period,now).seconds,0),blocked=open.filter(row=>row.status==='BLOCKED'),overdue=open.filter(row=>activityOverdue(row,now));
  const departments=[...new Set([...(person.departments||[]),...tasks.map(row=>row.department)].filter(Boolean))];
  const active=ownEntries.filter(row=>!row.endedAt&&new Date(row.startedAt)<period.end),longTimers=active.filter(row=>+now-+new Date(row.startedAt)>45*60000).length;
  const effort=open.map(task=>({...task,processName:task.process?.name||task.title,...estimateRemaining(task,referenceIndex.get(task.processId+':'+task.department)||[])}));
  const completedIds=new Set(completed.map(task=>task.id)),effortIndex=new Map(effort.map(task=>[task.id,task]));
  const remainingSeconds=effort.reduce((sum,task)=>sum+(task.remainingSeconds||0),0),unknownActivities=effort.filter(task=>task.remainingSeconds===null).length;
  const perActivity=new Map<string,number>();
  for(const entry of ownEntries)if(entry.activityId)perActivity.set(entry.activityId,(perActivity.get(entry.activityId)||0)+entryAllocation(entry,period,now).seconds);
  const composition=new Map<string,{name:string;activities:number;completed:number;recordedSeconds:number;timedActivities:number;remainingSeconds:number;unknown:number}>();
  for(const task of tasks.filter(row=>row.status!=='DISREGARDED')){
   const key=(task.processId||task.title)+':'+task.department,group=composition.get(key)||{name:task.process?.name||task.title,activities:0,completed:0,recordedSeconds:0,timedActivities:0,remainingSeconds:0,unknown:0};
   group.activities++;if(completedIds.has(task.id))group.completed++;
   const recorded=perActivity.get(task.id)||0;group.recordedSeconds+=recorded;if(recorded>0)group.timedActivities++;
   const pending=effortIndex.get(task.id);if(pending){group.remainingSeconds+=pending.remainingSeconds||0;if(pending.remainingSeconds===null)group.unknown++;}composition.set(key,group);
  }
  const adHoc=ownEntries.filter(entry=>entry.source==='AD_HOC');
  if(adHoc.length)composition.set('AD_HOC',{name:'Atividades avulsas',activities:new Set(adHoc.map(entry=>entry.activityId)).size,completed:0,recordedSeconds:adHoc.reduce((sum,entry)=>sum+entryAllocation(entry,period,now).seconds,0),timedActivities:new Set(adHoc.map(entry=>entry.activityId)).size,remainingSeconds:0,unknown:0});
  const taskIds=new Set(tasks.map(task=>task.id)),other=ownEntries.filter(entry=>entry.source!=='AD_HOC'&&(!entry.activityId||!taskIds.has(entry.activityId)));
  if(other.length){const count=new Set(other.map(entry=>entry.activityId||'unknown')).size;composition.set('OTHER',{name:'Outras atividades com apontamento',activities:count,completed:0,recordedSeconds:other.reduce((sum,entry)=>sum+entryAllocation(entry,period,now).seconds,0),timedActivities:count,remainingSeconds:0,unknown:0});}
  const deliveredPlanned=planned.filter(row=>row.status==='COMPLETED').length;
  return {...person,remainingSeconds,unknownActivities,knownDemandSeconds:seconds+remainingSeconds,effort,composition:[...composition.values()].sort((a,b)=>(b.recordedSeconds+b.remainingSeconds)-(a.recordedSeconds+a.remainingSeconds)),name:person.name||person.email,departments,seconds,open:open.length,overdue:overdue.length,blocked:blocked.length,completed:completed.length,planned:planned.length,deliveredPlanned,completion:planned.length?Math.round(100*deliveredPlanned/planned.length):null,activeTimers:active.length,longTimers,pending:open.sort((a,b)=>(activityDueDay(a)||'9999').localeCompare(activityDueDay(b)||'9999')).map(row=>({id:row.id,title:row.title,client:row.client.name,status:row.status,dueDate:activityDueDay(row),blockedReason:row.blockedReason||null}))};
 });
 return {period:{from:period.from,to:period.to,days:period.days,workingDays:Math.max(0,period.days-nonWorkingCalendar(period.from,period.to).length)},generatedAt:now.toISOString(),referenceWindowDays:90,people:rows.sort((a,b)=>b.knownDemandSeconds-a.knownDemandSeconds||a.name.localeCompare(b.name,'pt-BR'))};
}
export type CollaboratorPanelData=ReturnType<typeof buildCollaboratorPanel>;
