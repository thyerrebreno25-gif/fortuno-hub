import {beforeEach,afterEach,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
vi.mock('./auth',()=>({canManageOperations:(role:string)=>['MASTER','ADMIN','MANAGER'].includes(role)}));
const m=vi.hoisted(()=>({process:vi.fn(),configurations:vi.fn(),activities:vi.fn(),count:vi.fn(),remove:vi.fn(),archive:vi.fn(),stop:vi.fn(),events:vi.fn(),audit:vi.fn(),transaction:vi.fn(),lock:vi.fn()}));
vi.mock('@/lib/prisma',()=>({prisma:{operationProcess:{findFirst:m.process},operationClientProcess:{findMany:m.configurations},operationActivity:{findMany:m.activities,count:m.count},$transaction:m.transaction}}));
import {deleteRoutineSection,previewRoutineSectionDeletion} from './routine-section-delete-server';
const member={userId:'manager',organizationId:'org',role:'MASTER',canEdit:true} as never;
const date=new Date('2026-12-09T12:00Z'),process={id:'section',name:'Conferência extra',department:'Rotinas configuradas',active:true,normalizedName:'CONFERENCIA EXTRA',updatedAt:date};
const activity={id:'future',updatedAt:date,status:'OPEN',rescheduledAt:null,scheduledDate:new Date('2026-12-10T00:00Z'),dueAt:new Date('2026-12-10T21:00Z'),timeEntries:[],comments:[],attachments:[],checklistItems:[],disregardReview:null};
const input={reason:'Seção não utilizada na operação',confirmation:'EXCLUIR SEÇÃO'};
beforeEach(()=>{vi.resetAllMocks();vi.useFakeTimers();vi.setSystemTime(date);m.process.mockResolvedValue(process);m.configurations.mockResolvedValue([{id:'r1',clientId:'a',updatedAt:date},{id:'r2',clientId:'b',updatedAt:date}]);m.activities.mockResolvedValue([activity]);m.count.mockResolvedValue(12);m.remove.mockResolvedValue({count:1});m.transaction.mockImplementation(async fn=>fn({$executeRaw:m.lock,$queryRaw:m.lock,operationProcess:{findFirst:m.process,update:m.archive},operationClientProcess:{findMany:m.configurations,updateMany:m.stop},operationActivity:{findMany:m.activities,count:m.count,updateMany:m.remove},operationEvent:{createMany:m.events},auditLog:{create:m.audit}}));});
afterEach(()=>vi.useRealTimers());
it('previews affected clients and removes only untouched future occurrences, archiving the section and preserving all historical relations',async()=>{
 const preview=await previewRoutineSectionDeletion(member,'section');expect(preview).toMatchObject({clients:2,routines:2,removedActivities:1,preservedActivities:11});
 expect(m.activities.mock.calls[0][0].where).toMatchObject({organizationId:'org',processId:'section',clientProcessId:{not:null},scheduledDate:{gte:new Date('2026-12-10T00:00Z')}});
 await expect(deleteRoutineSection(member,'section',{...input,fingerprint:preview.fingerprint})).resolves.toMatchObject({ok:true,removedActivities:1});
 expect(m.remove.mock.calls[0][0].where).toMatchObject({organizationId:'org',processId:'section',id:{in:['future']}});expect(m.archive).toHaveBeenCalledWith({where:{id:'section'},data:{active:false,normalizedName:'CONFERENCIA EXTRA:ARCHIVED:section'}});
 expect(m.stop.mock.calls[0][0]).toMatchObject({where:{processId:'section',active:true,client:{organizationId:'org'}},data:{active:false}});expect(m.events.mock.calls[0][0].data).toHaveLength(1);expect(m.audit.mock.calls[0][0].data.afterData.preserveThrough).toBe('2026-12-09');
});
it('preserves completed, blocked, worked, annotated and manually rescheduled future activities',async()=>{
 m.activities.mockResolvedValue([activity,{...activity,id:'done',status:'COMPLETED'},{...activity,id:'blocked',status:'BLOCKED'},{...activity,id:'timer',timeEntries:[{id:'t'}]},{...activity,id:'comment',comments:[{id:'c'}]},{...activity,id:'attachment',attachments:[{id:'a'}]},{...activity,id:'check',checklistItems:[{completed:true,disregardedAt:null,comment:null}]},{...activity,id:'rescheduled',rescheduledAt:date},{...activity,id:'due-today',dueAt:date},{...activity,id:'approval',disregardReview:{status:'PENDING'}}]);
 const preview=await previewRoutineSectionDeletion(member,'section');expect(preview.removedActivities).toBe(1);await deleteRoutineSection(member,'section',{...input,fingerprint:preview.fingerprint});expect(m.remove.mock.calls[0][0].where.id.in).toEqual(['future']);
});
it('requires a new preview after concurrent changes and rejects malformed confirmation before writes',async()=>{
 const preview=await previewRoutineSectionDeletion(member,'section');m.activities.mockResolvedValue([{...activity,timeEntries:[{id:'new-timer'}]}]);
 await expect(deleteRoutineSection(member,'section',{...input,fingerprint:preview.fingerprint})).rejects.toMatchObject({status:409});expect(m.archive).not.toHaveBeenCalled();expect(m.remove).not.toHaveBeenCalled();
 await expect(deleteRoutineSection(member,'section',{...input,confirmation:'',fingerprint:preview.fingerprint})).rejects.toMatchObject({status:400});
});
it('allows an empty custom section to be archived without touching activities',async()=>{m.configurations.mockResolvedValue([]);m.activities.mockResolvedValue([]);m.count.mockResolvedValue(0);const preview=await previewRoutineSectionDeletion(member,'section');await deleteRoutineSection(member,'section',{...input,fingerprint:preview.fingerprint});expect(m.remove).not.toHaveBeenCalled();expect(m.archive).toHaveBeenCalled();});
it('blocks read-only access, foreign sections and built-in columns',async()=>{
 for(const patch of [{role:'OPERATOR'},{canEdit:false}])await expect(previewRoutineSectionDeletion({...member as object,...patch} as never,'section')).rejects.toMatchObject({status:403});expect(m.process).not.toHaveBeenCalled();
 m.process.mockResolvedValueOnce(null);await expect(previewRoutineSectionDeletion(member,'foreign')).rejects.toMatchObject({status:404});expect(m.process.mock.calls[0][0].where).toEqual({id:'foreign',organizationId:'org',active:true});
 m.process.mockResolvedValueOnce({...process,name:'Conciliação de Pagamentos',department:'Operação'});await expect(previewRoutineSectionDeletion(member,'section')).rejects.toMatchObject({status:400});expect(m.transaction).not.toHaveBeenCalled();
});
it.each(['Envio Info. Contabilidade','Lançamento de Recebimento','Importar Meios de Recebimento'])('keeps the built-in automatic section %s out of global deletion',async name=>{m.process.mockResolvedValue({...process,name,department:'Operação'});await expect(previewRoutineSectionDeletion(member,'section')).rejects.toMatchObject({status:400});expect(m.transaction).not.toHaveBeenCalled();});
