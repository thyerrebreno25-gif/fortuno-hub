import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({member:vi.fn(),users:vi.fn(),user:vi.fn(),activities:vi.fn(),routines:vi.fn(),clients:vi.fn(),timers:vi.fn(),activityUpdate:vi.fn(),routineUpdate:vi.fn(),clientUpdate:vi.fn(),timerUpdate:vi.fn(),events:vi.fn(),audit:vi.fn(),lock:vi.fn(),transaction:vi.fn(),permissions:vi.fn()}));
vi.mock("./settings-auth",()=>({SETTINGS_ADMIN_ROLES:new Set(["MASTER","ADMIN"])}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/lib/prisma",()=>({prisma:{organizationMember:{findFirst:m.member,findMany:vi.fn(async()=>[{role:"OPERATOR",user:{id:"new",name:"Novo"}}])},user:{findUnique:m.user,findMany:m.users},operationActivity:{findMany:m.activities},operationClientProcess:{findMany:m.routines},client:{findMany:m.clients},operationTimeEntry:{findMany:m.timers},$transaction:m.transaction}}));
import {memberHandoffOptions,handoffMemberWork} from "./member-handoff";
const current={id:"admin-member",userId:"admin",organizationId:"org",role:"MASTER"} as never;
const timestamp=new Date("2026-12-22T10:00:00Z"),activity={id:"open",status:"BLOCKED",updatedAt:timestamp},routine={id:"routine",updatedAt:timestamp},client={id:"client",name:"Cliente",updatedAt:timestamp,payableResponsibleId:"old",receivableResponsibleId:"other",generalResponsibleId:"old"};
beforeEach(()=>{
 vi.clearAllMocks();m.member.mockImplementation(async args=>args.where.id?{role:"MASTER"}:args.where.userId==="new"?{role:"OPERATOR",user:{id:"new",name:"Novo"}}:null);m.user.mockResolvedValue({id:"old",name:"Anterior"});m.users.mockResolvedValue([{id:"old",name:"Anterior",memberships:[]}]);m.activities.mockResolvedValue([]);m.routines.mockResolvedValue([]);m.clients.mockResolvedValue([]);m.timers.mockResolvedValue([]);m.permissions.mockResolvedValue({OPERATIONS:{canView:true,canEdit:true}});
 m.activityUpdate.mockResolvedValue({count:1});m.routineUpdate.mockResolvedValue({count:1});m.clientUpdate.mockResolvedValue({count:1});m.timerUpdate.mockResolvedValue({count:1});
 m.transaction.mockImplementation(async run=>run({$executeRaw:m.lock,$queryRaw:m.lock,organizationMember:{findFirst:m.member},user:{findUnique:m.user},operationActivity:{findMany:m.activities,updateMany:m.activityUpdate},operationClientProcess:{findMany:m.routines,updateMany:m.routineUpdate},client:{findMany:m.clients,updateMany:m.clientUpdate},operationTimeEntry:{findMany:m.timers,updateMany:m.timerUpdate},operationEvent:{createMany:m.events},auditLog:{create:m.audit}}));
});
function work(){m.activities.mockResolvedValueOnce([activity]);m.routines.mockResolvedValueOnce([routine]);m.clients.mockResolvedValueOnce([client]);m.timers.mockResolvedValueOnce([{id:"timer",activityId:"open",startedAt:timestamp}]);}
it("recovers removed users through organization-scoped pending work and previews exact client roles",async()=>{
 work();const result=await memberHandoffOptions(current,"old");expect(result.preview).toMatchObject({source:{id:"old",removed:true},counts:{activities:1,routines:1,clients:1,payable:1,receivable:0,general:1,runningTimers:1}});expect(result.replacements).toEqual([{id:"new",name:"Novo"}]);
 expect(m.activities.mock.calls[0][0].where).toEqual({organizationId:"org",responsibleId:"old",deletedAt:null,status:{in:["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]}});expect(m.routines.mock.calls[0][0].where.client).toEqual({organizationId:"org"});expect(m.clientUpdate).not.toHaveBeenCalled();
});
it("atomically transfers pending activities, routine defaults and only matching roles while preserving history",async()=>{
 work();const preview=(await memberHandoffOptions(current,"old")).preview!;work();const result=await handoffMemberWork(current,"old",{replacementUserId:"new",version:preview.version});expect(result).toMatchObject({counts:{activities:1,routines:1,clients:1},pausedTimers:1});
 expect(m.activityUpdate.mock.calls[0][0]).toMatchObject({where:{organizationId:"org",responsibleId:"old",deletedAt:null,id:{in:["open"]}},data:{responsibleId:"new"}});expect(m.activityUpdate.mock.calls[1][0].data).toEqual({status:"PAUSED"});
 expect(m.clientUpdate.mock.calls.map(c=>c[0].data)).toEqual([{payableResponsibleId:"new"},{generalResponsibleId:"new"}]);expect(m.routineUpdate.mock.calls[0][0].data).toEqual({responsibleId:"new"});
 expect(m.timerUpdate.mock.calls[0][0]).toMatchObject({where:{id:"timer",endedAt:null},data:{seconds:expect.any(Number),endedAt:expect.any(Date)}});expect(m.events.mock.calls[0][0].data[0]).toMatchObject({activityId:"open",userId:"admin",type:"ASSIGNED",metadata:{fromResponsibleId:"old",toResponsibleId:"new"}});expect(m.audit.mock.calls[0][0].data.action).toBe("MEMBER_PORTFOLIO_TRANSFERRED");
});
it("rejects stale previews, self destinations and inactive/foreign or unprivileged recipients before mutations",async()=>{
 work();const preview=(await memberHandoffOptions(current,"old")).preview!;
 for(const [replacementUserId,version] of [["new","0".repeat(64)],["old",preview.version]]){work();await expect(handoffMemberWork(current,"old",{replacementUserId,version})).rejects.toMatchObject({status:replacementUserId==="old"?400:409});}
 m.member.mockImplementation(async args=>args.where.id?{role:"MASTER"}:null);work();await expect(handoffMemberWork(current,"old",{replacementUserId:"new",version:preview.version})).rejects.toMatchObject({status:400});expect(m.activityUpdate).not.toHaveBeenCalled();expect(m.audit).not.toHaveBeenCalled();
});
it("does not expose foreign orphan users or permit a non-administrator",async()=>{
 await expect(memberHandoffOptions(current,"foreign")).rejects.toMatchObject({status:404});expect(m.user).not.toHaveBeenCalled();await expect(memberHandoffOptions({...current as object,role:"OPERATOR"} as never)).rejects.toMatchObject({status:403});
});
