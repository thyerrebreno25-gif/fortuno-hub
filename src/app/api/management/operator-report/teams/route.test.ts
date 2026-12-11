
import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permissions:vi.fn(),configs:vi.fn(),save:vi.fn()}));
vi.mock("@/modules/assistant/auth",()=>({getMemberForModule:m.member}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/modules/management/team-report-delivery",()=>({teamReportConfigs:m.configs,saveTeamReportConfig:m.save}));
import {GET,PUT} from "./route";
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({userId:"master",organizationId:"org",role:"MASTER"});m.permissions.mockResolvedValue({MANAGEMENT:{canView:true,canManage:true,canExport:true}});m.configs.mockResolvedValue([]);m.save.mockResolvedValue([]);});
const put=(body:unknown)=>PUT(new Request("https://hub.test/api/management/operator-report/teams",{method:"PUT",body:JSON.stringify(body)}));
it("requires management configuration and export permission",async()=>{
 m.member.mockResolvedValueOnce({role:"OPERATOR"});expect((await GET()).status).toBe(403);
 m.permissions.mockResolvedValueOnce({MANAGEMENT:{canView:true,canManage:false,canExport:true}});expect((await put({team:"Elite do Fluxo",spaceName:"spaces/team",enabled:true})).status).toBe(403);expect(m.save).not.toHaveBeenCalled();
});
it("derives the organization and actor from the session and rejects forged fields",async()=>{
 const input={team:"Elite do Fluxo",spaceName:"spaces/team",enabled:true};
 expect((await put({...input,organizationId:"other"})).status).toBe(400);expect(m.save).not.toHaveBeenCalled();
 expect((await put(input)).status).toBe(200);expect(m.save).toHaveBeenCalledWith({...input,organizationId:"org",userId:"master"});
});
it("returns only the current organization's configuration without caching",async()=>{
 const r=await GET();expect(r.headers.get("Cache-Control")).toBe("private, no-store");expect(m.configs).toHaveBeenCalledWith("org");
});
it("does not expose private provider or database errors",async()=>{
 m.save.mockRejectedValueOnce(Error("PRIVATE_TOKEN"));const r=await put({team:"Elite do Fluxo",spaceName:"spaces/team",enabled:true});expect(r.status).toBe(503);expect(await r.text()).not.toContain("PRIVATE_TOKEN");
});
