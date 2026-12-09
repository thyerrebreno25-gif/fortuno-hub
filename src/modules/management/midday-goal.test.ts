import {expect,it} from 'vitest';
import {middayCounts,middayCutoff,middayProgress} from './midday-goal';
const cutoff='2026-12-09T16:00:00.000Z';
const counts=(scheduled:number,completed:number,ignored=0,unknown=0)=>({scheduled,completed,ignored,unknown});
it('marks percentages below 50%, keeps exactly 50% on target and does not round a failure into success',()=>{
 expect(middayCutoff('2026-12-09').toISOString()).toBe(cutoff);
 expect(middayProgress([counts(10,4)],cutoff,cutoff)).toMatchObject({planned:10,percent:40,alert:true,label:'40%'});
 expect(middayProgress([counts(10,5)],cutoff,cutoff)).toMatchObject({percent:50,alert:false});
 expect(middayProgress([counts(10000,4999)],cutoff,cutoff)).toMatchObject({alert:true,label:'49,9%'});
});
it('weights squads by actual task counts, excludes disregarded activities and never invents alerts for missing data or no tasks',()=>{
 expect(middayProgress([counts(1,1),counts(9,0)],cutoff,cutoff)).toMatchObject({planned:10,completed:1,percent:10,alert:true});
 expect(middayProgress([counts(10,4,2)],cutoff,cutoff)).toMatchObject({planned:8,percent:50,alert:false});
 for(const rows of [[counts(0,0)],[counts(10,4,0,1)],[null]])expect(middayProgress(rows,cutoff,cutoff)).toMatchObject({percent:null,alert:false});
 expect(middayProgress([counts(10,1)],'2026-12-09T15:00:00Z',cutoff).alert).toBe(false);
});
it('replays completion and ownership at 13h, excluding later completions and activities created afterwards',()=>{
 const base={responsibleId:'ana',status:'OPEN',completedAt:null,deletedAt:null,updatedAt:new Date('2026-12-09T12:00Z'),createdAt:new Date('2026-12-09T10:00Z'),events:[]};
 const end=new Date(+new Date(cutoff)+1),late=new Date('2026-12-09T17:00Z');
 const rows=[base,{...base,status:'COMPLETED',completedAt:new Date(cutoff)},{...base,status:'COMPLETED',completedAt:late,updatedAt:late,events:[{type:'CREATED',message:'',metadata:null,createdAt:base.createdAt}]},{...base,createdAt:late},{...base,status:'DISREGARDED'},{...base,responsibleId:'bruno',events:[{type:'ASSIGNED',message:'',metadata:{fromResponsibleId:'ana',toResponsibleId:'bruno'},createdAt:late}]}];
 const result=middayCounts(rows,['ana','bruno'],end);expect(result.get('ana')).toEqual({scheduled:5,completed:1,ignored:1,unknown:0});expect(result.get('bruno')?.scheduled).toBe(0);
});
