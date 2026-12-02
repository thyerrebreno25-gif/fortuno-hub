import {expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({find:vi.fn(),count:vi.fn()}));
vi.mock('@/lib/prisma',()=>({prisma:{client:{findMany:m.find,count:m.count},$transaction:async(tasks:Array<Promise<unknown>>)=>Promise.all(tasks)}}));
import {clientRepository} from './client.repository';
it('returns the exit status without exposing process checklists, contracts or notes through the clients API',async()=>{
 m.find.mockResolvedValue([{id:'client',name:'Cliente',active:true,onboardings:[{status:'IN_PROGRESS',projectData:{workflowType:'OFFBOARDING',stages:[{title:'Private checklist'}],registration:{monthlyFee:'Private contract'}}}]}]);m.count.mockResolvedValue(1);
 const result=await clientRepository.list({organizationId:'org',page:1,pageSize:10,status:'active'});
 expect(result.clients[0]).toEqual({id:'client',name:'Cliente',active:true,lifecycleStatus:'EXITING'});expect(JSON.stringify(result)).not.toContain('Private');expect(m.find).toHaveBeenCalledWith(expect.objectContaining({where:{organizationId:'org',active:true},include:expect.objectContaining({onboardings:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:{status:true,projectData:true}}})}));
});
