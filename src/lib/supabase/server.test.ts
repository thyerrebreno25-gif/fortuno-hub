import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({user:vi.fn(),active:vi.fn(),signOut:vi.fn()}));
vi.mock("next/headers",()=>({cookies:async()=>({get:()=>undefined,set:vi.fn()})}));
vi.mock("@supabase/ssr",()=>({createServerClient:()=>({auth:{getUser:m.user,signOut:m.signOut}})}));
vi.mock("@/modules/settings/server/member-access",()=>({primaryMembershipIsActive:m.active}));
import {createClient} from "./server";
beforeEach(()=>{vi.resetAllMocks();m.user.mockResolvedValue({data:{user:{id:"operator"}},error:null});m.active.mockResolvedValue(true);});
it("blocks an already authenticated inactive member in every server-side getUser call",async()=>{
 m.active.mockResolvedValue(false);const result=await (await createClient()).auth.getUser();expect(result.data.user).toBeNull();expect(result.error).toMatchObject({status:403,code:"MEMBER_INACTIVE"});expect(m.signOut).not.toHaveBeenCalled();
});
it("keeps active identities, initial unauthenticated flows and other auth functions unchanged",async()=>{
 const client=await createClient();expect((await client.auth.getUser("jwt")).data.user).toEqual({id:"operator"});expect(m.user).toHaveBeenCalledWith("jwt");
 m.user.mockResolvedValue({data:{user:null},error:null});m.active.mockClear();expect((await client.auth.getUser()).data.user).toBeNull();expect(m.active).not.toHaveBeenCalled();await client.auth.signOut();expect(m.signOut).toHaveBeenCalledOnce();
});
