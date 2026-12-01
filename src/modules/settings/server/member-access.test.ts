import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const find=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/prisma",()=>({prisma:{organizationMember:{findFirst:find}}}));
import {primaryMembershipIsActive} from "./member-access";
beforeEach(()=>vi.resetAllMocks());
it("checks exactly the primary membership used by Hub authorization",async()=>{
 find.mockResolvedValue({active:false});expect(await primaryMembershipIsActive("operator")).toBe(false);
 expect(find).toHaveBeenCalledWith({where:{userId:"operator"},orderBy:{createdAt:"asc"},select:{active:true}});
 find.mockResolvedValue({active:true});expect(await primaryMembershipIsActive("operator")).toBe(true);
});
it("keeps initial invite/organization setup possible without an existing membership and fails closed on database errors",async()=>{
 find.mockResolvedValue(null);expect(await primaryMembershipIsActive("new")).toBe(true);
 find.mockRejectedValue(new Error("database unavailable"));await expect(primaryMembershipIsActive("operator")).rejects.toThrow();
});
