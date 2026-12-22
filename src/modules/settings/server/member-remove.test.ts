import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({transaction:vi.fn(),find:vi.fn(),remove:vi.fn(),audit:vi.fn(),transfer:vi.fn(),actor:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:m.transaction}}));
vi.mock("./member-handoff",()=>({lockMemberWork:vi.fn(),requireHandoffActor:m.actor,transferMemberWork:m.transfer,MemberHandoffError:class extends Error{constructor(message:string,public status=400){super(message);}}}));
import {removeMemberAccess} from "./member-remove";
const current={id:"admin-member",organizationId:"org",userId:"admin",role:"MASTER"} as never;
beforeEach(()=>{vi.resetAllMocks();m.find.mockResolvedValue({id:"old-member",userId:"old",role:"OPERATOR",active:false,user:{name:"Anterior",email:"example@example.test"}});m.transfer.mockResolvedValue({counts:{activities:1}});m.transaction.mockImplementation(async run=>run({$queryRaw:vi.fn(),organizationMember:{findFirst:m.find,delete:m.remove},auditLog:{create:m.audit}}));});
it("hands off ownership before removing the membership in the same transaction",async()=>{
 const handoff={replacementUserId:"new",version:"a".repeat(64)};await removeMemberAccess(current,"old-member",handoff);expect(m.transfer).toHaveBeenCalledWith(expect.anything(),current,"old",handoff);expect(m.transfer.mock.invocationCallOrder[0]).toBeLessThan(m.remove.mock.invocationCallOrder[0]);expect(m.audit.mock.calls[0][0].data).toMatchObject({action:"ORGANIZATION_MEMBER_REMOVED",afterData:{sourceUserId:"old",replacementUserId:"new"}});
});
it("does not remove access if the transfer or authorization fails",async()=>{
 m.transfer.mockRejectedValue(Error("Escolha o substituto"));await expect(removeMemberAccess(current,"old-member")).rejects.toThrow("substituto");expect(m.remove).not.toHaveBeenCalled();expect(m.audit).not.toHaveBeenCalled();
});
it("protects own access, Master and foreign memberships",async()=>{
 await expect(removeMemberAccess(current,"admin-member")).rejects.toThrow("próprio");m.find.mockResolvedValueOnce(null);await expect(removeMemberAccess(current,"foreign")).rejects.toMatchObject({status:404});m.find.mockResolvedValueOnce({role:"MASTER"});await expect(removeMemberAccess(current,"master")).rejects.toMatchObject({status:400});expect(m.remove).not.toHaveBeenCalled();
});
