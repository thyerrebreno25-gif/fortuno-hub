import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({member:vi.fn(),active:vi.fn(),permissions:vi.fn(),collect:vi.fn(),run:vi.fn(),monitor:vi.fn(),notices:vi.fn(),members:vi.fn()}));
vi.mock("@/modules/settings/server/settings-auth",()=>({getSettingsMember:m.member,SETTINGS_ADMIN_ROLES:new Set(["MASTER","ADMIN"])}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/modules/integrations/health-server",()=>({collectIntegrationHealth:m.collect,monitorId:(org:string)=>"monitor:"+org}));
vi.mock("@/modules/integrations/health-monitor",()=>({runIntegrationMonitor:m.run,incidentPrefix:(org:string)=>"health:"+org,alertRecipients:(members:unknown[])=>members}));
vi.mock("@/lib/prisma",()=>({prisma:{organizationMember:{findFirst:m.active,findMany:m.members},managementSyncState:{findUnique:m.monitor},notice:{findMany:m.notices}}}));
import {GET,POST} from "./route";
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({id:"member",organizationId:"org",userId:"owner",role:"MASTER"});m.active.mockResolvedValue({id:"member"});m.permissions.mockResolvedValue({SETTINGS:{canView:true}});m.collect.mockResolvedValue({checkedAt:"date",items:[]});m.monitor.mockResolvedValue(null);m.notices.mockResolvedValue([]);m.members.mockResolvedValue([{role:"MASTER",user:{name:"Owner"}}]);m.run.mockResolvedValue({skipped:false});});
it("denies unauthenticated, operator, inactive and unauthorized configuration access",async()=>{
 m.member.mockResolvedValue(null);expect((await GET()).status).toBe(401);
 m.member.mockResolvedValue({role:"OPERATOR"});expect((await GET()).status).toBe(403);
 m.member.mockResolvedValue({id:"member",organizationId:"org",role:"ADMIN"});m.active.mockResolvedValue(null);expect((await GET()).status).toBe(403);
 m.active.mockResolvedValue({id:"member"});m.permissions.mockResolvedValue({SETTINGS:{canView:false}});expect((await POST()).status).toBe(403);
 expect(m.collect).not.toHaveBeenCalled();expect(m.run).not.toHaveBeenCalled();
});
it("scopes every status read to the authenticated organization without performing probes on GET",async()=>{
 const response=await GET();expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("private, no-store");
 expect(m.collect).toHaveBeenCalledWith("org");expect(m.run).not.toHaveBeenCalled();
 expect(m.notices.mock.calls[0][0].where.organizationId).toBe("org");expect(await response.json()).toMatchObject({recipients:["Owner"],verification:null});
});
it("manual verification uses the shared rate-limited monitor and reports skipped checks honestly",async()=>{
 m.run.mockResolvedValue({skipped:true});const body=await(await POST()).json();expect(body.verification.skipped).toBe(true);expect(m.run).toHaveBeenCalledWith("org",expect.any(Date),true);
});
it("returns a safe error rather than exception details when a status query fails",async()=>{
 m.collect.mockRejectedValue(Error("SECRET database internals"));const response=await GET();expect(response.status).toBe(503);expect(JSON.stringify(await response.json())).not.toContain("SECRET");
});
