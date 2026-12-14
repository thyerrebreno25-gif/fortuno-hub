import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),clients:vi.fn(),members:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{client:{findMany:m.clients},organizationMember:{findMany:m.members}}}));
vi.mock("@/modules/atendimento/auth",()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission,SERVICE_CENTER_MANAGER_ROLES:new Set(["MASTER","ADMIN","MANAGER"])}));
import {GET} from "./route";
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({role:"OPERATOR",organizationId:"org",user:{id:"user",email:"user@example.com",name:"Ana"}});m.permission.mockResolvedValue({canView:true,canManage:true});m.clients.mockResolvedValue([]);m.members.mockResolvedValue([]);});
it("hides the administrative toolbar from operators even when legacy manage permissions exist",async()=>{
 const result=await(await GET()).json();expect(result.currentUser.canManage).toBe(true);expect(result.currentUser.canConfigureEmails).toBe(false);
});
it("keeps the management toolbar available to the Master",async()=>{m.member.mockResolvedValueOnce({role:"MASTER",organizationId:"org",user:{id:"user",email:"user@example.com"}});expect((await(await GET()).json()).currentUser.canConfigureEmails).toBe(true);});
