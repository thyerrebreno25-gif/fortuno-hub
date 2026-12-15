import {beforeEach,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
const m=vi.hoisted(()=>({query:vi.fn(),execute:vi.fn(),clients:vi.fn(),members:vi.fn(),client:vi.fn(),member:vi.fn(),author:vi.fn(),notice:vi.fn(),close:vi.fn(),audit:vi.fn(),transaction:vi.fn()}));
vi.mock('@/lib/prisma',()=>({prisma:{$queryRaw:m.query,client:{findMany:m.clients,findFirst:m.client},organizationMember:{findMany:m.members,findFirst:m.member},notionConnection:{findUnique:async()=>null},$transaction:m.transaction}}));
import {changeObligation,obligationId,readObligations} from './server';
import type {ObligationRow} from './model';
const member={userId:'operator',organizationId:'org',role:'OPERATOR' as const,canEdit:true,user:{name:'Operador',email:'operator@example.invalid'}};
const input={clientId:'client',month:'2027-01',kind:'VT',revision:1,action:'complete' as const};
let saved:ObligationRow;
beforeEach(()=>{
 vi.resetAllMocks();saved={id:obligationId('org','client','2027-01','VT'),organizationId:'org',clientId:'client',month:'2027-01',kind:'VT',status:'PENDING',dueDate:'2027-01-05',responsibleId:'operator',documents:[],reason:'',requestedBy:null,decidedBy:null,noticeId:null,revision:1,updatedAt:new Date()};
 const client={id:'client',name:'Cliente exemplo',payableResponsibleId:'operator',operationLeaderId:'manager',generalResponsibleId:null};
 m.client.mockResolvedValue(client);m.clients.mockResolvedValue([client]);m.members.mockResolvedValue([{id:'manager-member',user:{id:'operator',name:'Operador',email:'operator@example.invalid'}}]);m.member.mockResolvedValue({id:'manager-member'});m.author.mockResolvedValue({id:'operator-member'});
 m.query.mockImplementation(async(strings:TemplateStringsArray)=>{const sql=strings.join('?');if(sql.includes('SELECT DISTINCT'))return [];if(sql.includes('HubObligationTemplate'))return [];return [saved];});
 m.transaction.mockImplementation(async(fn)=>fn({$queryRaw:m.query,$executeRaw:m.execute,organizationMember:{findFirst:m.member,findFirstOrThrow:m.author,findMany:m.members},notice:{create:m.notice,updateMany:m.close},auditLog:{create:m.audit}}));
});
it('requires a registered document before completion',async()=>{await expect(changeObligation(member,input)).rejects.toThrow('documento');expect(m.execute.mock.calls.some(call=>/UPDATE|INSERT/.test(call[0].join('')))).toBe(false);expect(m.audit).not.toHaveBeenCalled();});
it('refuses an outdated revision without writing monthly data',async()=>{await expect(changeObligation(member,{...input,revision:0})).rejects.toMatchObject({status:409});expect(m.audit).not.toHaveBeenCalled();});
it('only an operational manager can approve disregard',async()=>{saved.status='REVIEW';saved.requestedBy='other';await expect(changeObligation(member,{...input,action:'approve'})).rejects.toMatchObject({status:403});expect(m.audit).not.toHaveBeenCalled();});
it('does not let the requester approve their own request',async()=>{saved.status='REVIEW';saved.requestedBy='operator';await expect(changeObligation({...member,role:'MANAGER'},{...input,action:'approve'})).rejects.toMatchObject({status:403});expect(m.audit).not.toHaveBeenCalled();});
it('returns a rejected request to the open list and closes its review notice',async()=>{saved.status='REVIEW';saved.requestedBy='other';saved.noticeId='review';await changeObligation({...member,role:'MANAGER'},{...input,action:'reject'});expect(m.close).toHaveBeenCalledWith({where:{id:'review',organizationId:'org'},data:{closedAt:expect.any(Date)}});expect(m.execute.mock.calls.at(-1)).toContain('PENDING');expect(m.audit).toHaveBeenCalledOnce();});
it('keeps the justification and targets the client manager for approval',async()=>{await changeObligation(member,{...input,action:'request-disregard',reason:'Cliente não oferece este benefício'});expect(m.notice.mock.calls[0][0].data).toMatchObject({scope:'MEMBERS',body:expect.stringContaining('Cliente não oferece este benefício'),recipients:{create:[{memberId:'manager-member'}]}});expect(m.members.mock.calls.at(-1)![0].where.AND).toHaveLength(2);expect(m.execute.mock.calls.at(-1)).toContain('REVIEW');});
it('prevents an operator from changing due dates or reopening an approved disregard',async()=>{await expect(changeObligation(member,{...input,action:'set-date',dueDate:'2027-01-10'})).rejects.toMatchObject({status:403});saved.status='DISREGARDED';await expect(changeObligation(member,{...input,action:'reopen'})).rejects.toMatchObject({status:403});});
it('keeps a pending review protected against concurrent execution',async()=>{saved.status='REVIEW';await expect(changeObligation(member,input)).rejects.toMatchObject({status:409});expect(m.audit).not.toHaveBeenCalled();});

it('rejects tracking before January 2027 without reading or writing client data',async()=>{await expect(changeObligation(member,{...input,month:'2026-12'})).rejects.toThrow('janeiro de 2027');expect(m.client).not.toHaveBeenCalled();expect(m.query).not.toHaveBeenCalled();expect(m.transaction).not.toHaveBeenCalled();});

it('ao consultar todas, ações de outra carteira permanecem indisponíveis',async()=>{
 m.clients.mockResolvedValueOnce([{id:'client',name:'Cliente',payableResponsibleId:'operator'},{id:'other',name:'Outra empresa',payableResponsibleId:'other-user'}]).mockResolvedValueOnce([{id:'client'}]);
 const view=await readObligations(member,'2027-01','ALL');
 expect(view.scope).toBe('ALL');expect(view.clients.find(c=>c.id==='other')).toMatchObject({canReadDocuments:false,canEdit:false,canManage:false});expect(view.clients.find(c=>c.id==='client')).toMatchObject({canEdit:true});
 expect(m.clients.mock.calls[0][0].where).toEqual({organizationId:'org',active:true});
 expect(m.clients.mock.calls[1][0].where).toHaveProperty('OR');
});
