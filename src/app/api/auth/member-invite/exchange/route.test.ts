import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({find:vi.fn(),admin:vi.fn(),user:vi.fn(),session:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{organizationMemberInviteToken:{findUnique:m.find}}}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:m.admin}));
vi.mock("@/modules/settings/server/member-invite-token",()=>({hashMemberInviteToken:()=>"hash",isValidMemberInviteToken:()=>true}));
vi.mock("@/modules/settings/server/member-invite-delivery",()=>({isMemberAccessActivated:()=>false}));
vi.mock("@/modules/settings/server/member-invite-session",()=>({createFreshMemberActivationSession:m.session}));
import {POST} from "./route";
const request=()=>new Request("https://hub.test/api/auth/member-invite/exchange",{method:"POST",body:JSON.stringify({token:"test"})});
beforeEach(()=>{vi.resetAllMocks();m.admin.mockReturnValue({auth:{admin:{getUserById:m.user}}});m.user.mockResolvedValue({data:{user:{id:"user"}},error:null});m.session.mockResolvedValue({created:true,activationUrl:"https://hub.test/ativar-acesso"});});
it("refuses a previously valid invite for an inactive membership before issuing a new auth session",async()=>{
 m.find.mockResolvedValue({member:{id:"member",active:false,user:{id:"user",email:"operator@example.test"}}});
 const response=await POST(request());expect(response.status).toBe(403);expect(await response.json()).toMatchObject({code:"MEMBER_INACTIVE"});expect(m.admin).not.toHaveBeenCalled();expect(m.session).not.toHaveBeenCalled();
});
it("keeps activation available again for an active membership",async()=>{
 m.find.mockResolvedValue({member:{id:"member",active:true,user:{id:"user",email:"operator@example.test"}}});
 const response=await POST(request());expect(response.status).toBe(200);expect(m.session).toHaveBeenCalledWith(expect.anything(),"operator@example.test");
});
