import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),groups:vi.fn(),clients:vi.fn(),members:vi.fn(),users:vi.fn()}));
vi.mock('@/lib/prisma',()=>({prisma:{serviceTicket:{groupBy:m.groups},client:{findMany:m.clients},organizationMember:{findMany:m.members},user:{findMany:m.users}}}));
vi.mock('@/modules/atendimento/auth',()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission,SERVICE_CENTER_MANAGER_ROLES:new Set(['MASTER','ADMIN','MANAGER'])}));
import {GET} from './route';const get=(q='')=>GET(new Request('https://hub.test/api/atendimento/analytics?from=2026-10-01&to=2026-10-31'+q));
beforeEach(()=>{vi.clearAllMocks();m.member.mockResolvedValue({organizationId:'org',userId:'user',role:'MANAGER'});m.permission.mockResolvedValue({canView:true,canManage:false});m.groups.mockResolvedValue([]);m.clients.mockResolvedValue([{id:"client",name:"Cliente",notionSquad:null,serviceSquad:null}]);m.members.mockResolvedValue([{user:{id:"operator",name:"Ana",email:"a@example.test"}}]);m.users.mockResolvedValue([]);});
it('restricts team analytics to management',async()=>{m.member.mockResolvedValue({organizationId:'org',role:'OPERATOR'});expect((await get()).status).toBe(403);expect(m.groups).not.toHaveBeenCalled();});
it('scopes analytics to email channels, organization and the selected client and operator',async()=>{
 expect((await get('&clientId=client&assignedToId=operator')).status).toBe(200);
 for(const [query] of m.groups.mock.calls)expect(query.where).toMatchObject({organizationId:'org',source:{in:['GMAIL','MANUAL']},clientId:'client',assignedToId:'operator',mergedIntoId:null});
 expect(m.groups.mock.calls[3][0].where.AND.at(-1).messages).toEqual({some:{direction:'OUTBOUND',receivedAt:expect.any(Object)}});
 expect(m.groups.mock.calls[0][0].where.AND.at(-1).receivedAt.gte.toISOString()).toBe('2026-10-01T03:00:00.000Z');
});
it('keeps archived emails in period analysis without fetching bodies and rejects reversed dates',async()=>{
 await get();const filter=m.groups.mock.calls[0][0].where.AND;expect(JSON.stringify(filter)).not.toContain("MAILBOX_ARCHIVED");expect(m.groups.mock.calls[0][0]).not.toHaveProperty("include");
 m.groups.mockClear();expect((await GET(new Request('https://hub.test/api/atendimento/analytics?from=2026-11-03&to=2026-10-01'))).status).toBe(400);expect(m.groups).not.toHaveBeenCalled();
});
it('rejects calendar dates that would otherwise roll into another month',async()=>{expect((await GET(new Request('https://hub.test/api/atendimento/analytics?from=2026-02-30&to=2026-03-05'))).status).toBe(400);expect(m.groups).not.toHaveBeenCalled();});
it("blocks analytics for an operator with legacy manage permission",async()=>{m.member.mockResolvedValue({organizationId:"org",role:"OPERATOR"});m.permission.mockResolvedValue({canView:true,canManage:true});expect((await get()).status).toBe(403);expect(m.groups).not.toHaveBeenCalled();});
