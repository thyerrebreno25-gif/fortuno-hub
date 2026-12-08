import {expect,it} from 'vitest';
import {estimateRemaining,capacityReading,type EffortReference} from './effort';
import {buildCollaboratorPanel,type CollaboratorTask} from './model';
import {analyticsPeriod} from '@/modules/operations/analytics';
const ref=(patch:Partial<EffortReference>={}):EffortReference=>({clientId:null,processId:'process',department:'Pagar',medianSeconds:7200,samples:5,...patch});
it('prioritizes the same client and process with sufficient timed history',()=>{expect(estimateRemaining({clientId:'client',processId:'process',department:'Pagar',workedSeconds:1800},[ref({medianSeconds:1800}),ref({clientId:'client'})])).toMatchObject({remainingSeconds:5400,referenceSeconds:7200,samples:5,referenceScope:'CLIENT_PROCESS'});});
it('falls back to the process only when the client lacks sufficient samples',()=>{expect(estimateRemaining({clientId:'client',processId:'process',department:'Pagar'},[ref({clientId:'client',samples:2}),ref({medianSeconds:3600})])).toMatchObject({remainingSeconds:3600,referenceScope:'PROCESS'});});
it('does not assume a duration from task count or unrelated history',()=>{expect(estimateRemaining({processId:'other',department:'Pagar'},[ref()]).remainingSeconds).toBeNull();expect(estimateRemaining({processId:'process',department:'Pagar'},[ref({samples:2})]).remainingSeconds).toBeNull();expect(capacityReading(3600,0,10,28800)).toMatchObject({signal:'INCOMPLETE',incomplete:true});});
it('never treats an unfinished activity beyond its historical median as zero remaining work',()=>{expect(estimateRemaining({processId:'process',department:'Pagar',workedSeconds:9000},[ref()])).toMatchObject({remainingSeconds:null,beyondReference:true});});
it('subtracts time already applied to avoid counting it twice',()=>{const task=estimateRemaining({processId:'process',department:'Pagar',workedSeconds:3600},[ref()]);expect(capacityReading(3600,task.remainingSeconds!,0,28800).knownDemandSeconds).toBe(7200);});
it('identifies overload from five long tasks even when another person has ten quick tasks',()=>{
 const people=[{id:'quick',name:'A',email:'a@example.invalid'},{id:'slow',name:'B',email:'b@example.invalid'}];
 const task=(id:string,owner:string,process:string):CollaboratorTask=>({id,processId:process,title:'Atividade',status:'OPEN',responsibleId:owner,department:'Pagar',client:{name:'Exemplo'},scheduledDate:'2026-12-08',dueAt:null,completedAt:null,createdAt:'2026-12-08'});
 const tasks=[...Array.from({length:10},(_,i)=>task('q'+i,'quick','quick-process')),...Array.from({length:5},(_,i)=>task('s'+i,'slow','slow-process'))];
 const result=buildCollaboratorPanel(people,tasks,[],analyticsPeriod('2026-12-08','2026-12-08'),new Date('2026-12-08T16:00Z'),[ref({processId:'quick-process',medianSeconds:1800}),ref({processId:'slow-process',medianSeconds:7200})]);
 const quick=result.people.find(row=>row.id==='quick')!,slow=result.people.find(row=>row.id==='slow')!;
 expect(quick).toMatchObject({open:10,remainingSeconds:18000});expect(slow).toMatchObject({open:5,remainingSeconds:36000});
 expect(capacityReading(0,quick.remainingSeconds,0,28800).signal).toBe('WITHIN_REFERENCE');expect(capacityReading(0,slow.remainingSeconds,0,28800)).toMatchObject({signal:'OVERLOAD',overloadSeconds:7200,percentage:125});expect(result.people[0].id).toBe('slow');
});
