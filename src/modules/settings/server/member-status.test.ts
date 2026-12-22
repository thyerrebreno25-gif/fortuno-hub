import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({transaction:vi.fn(),lock:vi.fn(),find:vi.fn(),count:vi.fn(),update:vi.fn(),audit:vi.fn(),transfer:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:m.transaction}}));
vi.mock("./settings-auth",()=>({SETTINGS_ADMIN_ROLES:new Set(["MASTER","ADMIN"])}));
vi.mock("./member-handoff",()=>({lockMemberWork:async(tx:{ $executeRaw: typeof m.lock })=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"member-access-org"}))`;},transferMemberWork:m.transfer}));
import {setMemberActive} from "./member-status";
const current={id:"admin-member",userId:"admin",organizationId:"org",role:"MASTER"} as never;
const target={id:"target",userId:"old",active:true,role:"OPERATOR"};
beforeEach(()=>{
 vi.resetAllMocks();m.transfer.mockResolvedValue(null);m.find.mockImplementation(async args=>args.where.id==="admin-member"?{role:"MASTER"}:target);m.count.mockResolvedValue(1);m.update.mockResolvedValue({count:1});
 m.transaction.mockImplementation(async run=>run({$executeRaw:m.lock,$queryRaw:m.lock,organizationMember:{findFirst:m.find,count:m.count,updateMany:m.update},auditLog:{create:m.audit}}));
});
it("deactivates only the selected membership and records the change without touching tasks, history, profile, or Supabase",async()=>{
 expect(await setMemberActive(current,"target",false,true)).toEqual({active:false,changed:true});
 expect(m.update).toHaveBeenCalledWith({where:{id:"target",organizationId:"org",active:true},data:{active:false}});
 expect(m.audit.mock.lastCall![0].data).toMatchObject({action:"ORGANIZATION_MEMBER_DEACTIVATED",entityId:"target",beforeData:{active:true},afterData:{active:false,organizationId:"org"}});
 expect(m.find.mock.calls[1][0].where).toEqual({id:"target",organizationId:"org"});
});
it("reactivates the same membership and preserves every existing relationship",async()=>{
 m.find.mockImplementation(async args=>args.where.id==="admin-member"?{role:"ADMIN"}:{...target,active:false});
 expect(await setMemberActive(current,"target",true,false)).toEqual({active:true,changed:true});expect(m.update.mock.lastCall![0].data).toEqual({active:true});
});
it("rejects operators, self changes, Master targets, foreign members and stale settings",async()=>{
 await expect(setMemberActive({...current as object,role:"OPERATOR"} as never,"target",false,true)).rejects.toMatchObject({status:403});
 await expect(setMemberActive(current,"admin-member",false,true)).rejects.toMatchObject({status:400});
 for(const [row,status] of [[{...target,role:"MASTER"},400],[null,404],[{...target,active:false},409]] as const){m.find.mockImplementation(async args=>args.where.id==="admin-member"?{role:"MASTER"}:row);await expect(setMemberActive(current,"target",false,true)).rejects.toMatchObject({status});}
 expect(m.update).not.toHaveBeenCalled();
});
it("serializes access changes, rechecks actor authority and refuses removing the last administrator",async()=>{
 m.find.mockResolvedValueOnce(null);await expect(setMemberActive(current,"target",false,true)).rejects.toMatchObject({status:403});
 m.find.mockImplementation(async args=>args.where.id==="admin-member"?{role:"ADMIN"}:{...target,role:"ADMIN"});m.count.mockResolvedValue(0);
 await expect(setMemberActive(current,"target",false,true)).rejects.toMatchObject({status:409});expect(m.update).not.toHaveBeenCalled();
 expect(m.lock.mock.calls[0][1]).toBe("member-access-org");
});
it("treats an unchanged state as idempotent and rolls back a conflicting update",async()=>{
 expect(await setMemberActive(current,"target",true,true)).toEqual({active:true,changed:false});expect(m.update).not.toHaveBeenCalled();
 m.update.mockResolvedValue({count:0});await expect(setMemberActive(current,"target",false,true)).rejects.toMatchObject({status:409});expect(m.audit).not.toHaveBeenCalled();
});

it("blocks deactivation when the handoff fails, before changing access",async()=>{m.transfer.mockRejectedValue(Error("Escolha o substituto"));await expect(setMemberActive(current,"target",false,true)).rejects.toThrow("substituto");expect(m.update).not.toHaveBeenCalled();expect(m.audit).not.toHaveBeenCalled();});
