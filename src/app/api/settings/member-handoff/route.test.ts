import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),options:vi.fn(),transfer:vi.fn()}));
vi.mock("@/modules/settings/server/settings-auth",()=>({getSettingsMember:m.member}));
vi.mock("@/modules/settings/server/member-handoff",()=>({memberHandoffOptions:m.options,handoffMemberWork:m.transfer,MemberHandoffError:class extends Error{constructor(message:string,public status:number){super(message);}}}));
import {GET,POST} from "./route";
const current={organizationId:"org",userId:"admin",role:"MASTER"},version="a".repeat(64);
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue(current);m.options.mockResolvedValue({preview:null,sources:[],replacements:[]});m.transfer.mockResolvedValue({counts:{activities:2}});});
it("requires authentication and validates destination plus reviewed version",async()=>{
 m.member.mockResolvedValueOnce(null);expect((await GET(new Request("https://hub.test/api/settings/member-handoff"))).status).toBe(401);
 expect((await POST(new Request("https://hub.test",{method:"POST",body:JSON.stringify({sourceUserId:"old",replacementUserId:"new"})}))).status).toBe(400);expect(m.transfer).not.toHaveBeenCalled();
});
it("scopes preview and transfer to the authenticated organization and does not cache names",async()=>{
 const result=await GET(new Request("https://hub.test/api/settings/member-handoff?sourceUserId=old"));expect(result.headers.get("Cache-Control")).toBe("private, no-store");expect(m.options).toHaveBeenCalledWith(current,"old");
 const body={sourceUserId:"old",replacementUserId:"new",version};expect((await POST(new Request("https://hub.test",{method:"POST",body:JSON.stringify(body)}))).status).toBe(200);expect(m.transfer).toHaveBeenCalledWith(current,"old",body);
});
it("hides unexpected database errors and refuses forged extra organization fields",async()=>{
 m.options.mockRejectedValue(Error("private database"));const response=await GET(new Request("https://hub.test/api/settings/member-handoff"));expect(response.status).toBe(500);expect(JSON.stringify(await response.json())).not.toContain("private");
 expect((await POST(new Request("https://hub.test",{method:"POST",body:JSON.stringify({sourceUserId:"old",replacementUserId:"new",version,organizationId:"foreign"})}))).status).toBe(400);
});
