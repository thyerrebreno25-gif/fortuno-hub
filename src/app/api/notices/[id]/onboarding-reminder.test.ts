import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({member:vi.fn(),permissions:vi.fn(),find:vi.fn(),recipient:vi.fn()}));
vi.mock('@/lib/prisma',()=>({prisma:{notice:{findFirst:m.find},noticeRecipient:{update:m.recipient}}}));
vi.mock('@/modules/permissions/permissions',()=>({getRolePermissions:m.permissions}));
vi.mock('@/modules/notices/server/notice-auth',()=>({getNoticeMember:m.member,canManageNotices:()=>true,canBroadcastToOrganization:()=>true}));
import {PATCH,DELETE} from './route';
const context={params:Promise.resolve({id:'onboarding-open:project:stage:user'})};
beforeEach(()=>{vi.clearAllMocks();m.member.mockResolvedValue({id:'member',organizationId:'org',role:'MASTER'});m.permissions.mockResolvedValue({NOTICES:{canView:true,canEdit:true,canDelete:true,canManage:true}});m.find.mockResolvedValue({id:'onboarding-open:project:stage:user',recipients:[{id:'recipient',viewedAt:null,completedAt:null}]});m.recipient.mockResolvedValue({viewedAt:new Date(),completedAt:null});});
it.each(['complete','close','reopen','reopen-global'])('prevents %s from hiding a pending process reminder',async action=>{expect((await PATCH(new Request('https://hub.test',{method:'PATCH',body:JSON.stringify({action})}),context)).status).toBe(400);expect(m.find).not.toHaveBeenCalled();});
it('allows reading but not deleting the reminder independently of its source task',async()=>{expect((await PATCH(new Request('https://hub.test',{method:'PATCH',body:JSON.stringify({action:'viewed'})}),context)).status).toBe(200);expect(m.find).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({id:'onboarding-open:project:stage:user',organizationId:'org'})}));expect((await DELETE(new Request('https://hub.test',{method:'DELETE'}),context)).status).toBe(400);});

it("keeps connection incidents visible until the monitor confirms recovery",async()=>{
 const ctx={params:Promise.resolve({id:"integration-health:org:mail:key:episode"})};
 for(const action of ["complete","close","reopen-global"])expect((await PATCH(new Request("https://hub.test",{method:"PATCH",body:JSON.stringify({action})}),ctx)).status).toBe(400);
 expect((await DELETE(new Request("https://hub.test",{method:"DELETE"}),ctx)).status).toBe(400);
 expect(m.find).not.toHaveBeenCalled();
});
