import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({ticket:vi.fn(),message:vi.fn(),write:vi.fn(),read:vi.fn(),account:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{serviceTicket:{findFirst:m.ticket},serviceMessage:{findFirst:m.message},$executeRaw:m.write,$queryRaw:m.read}}));
vi.mock("./account-scope",()=>({currentWhatsAppAccount:m.account,accountMessageWhere:()=>({OR:[{providerMetadata:{path:["accountPhone"],equals:"5511"}}]})}));
import {markConversationRead,markConversationUnread,unreadCounts} from "./read-state";
const where={organizationId:"org",source:"WHATSAPP_API",recipientEmail:"wa-account:current:5511"},at=new Date("2026-12-03T12:00Z");
beforeEach(()=>{vi.resetAllMocks();m.account.mockResolvedValue({where,recipient:where.recipientEmail,connection:{phone:"5511",status:"CONNECTED",expiresAt:null}});m.ticket.mockResolvedValue({senderEmail:"wa-group:group"});m.message.mockResolvedValue({id:"message",receivedAt:at});m.read.mockResolvedValue([]);});
it("marks only the caller's canonical conversation, validating historical messages against the same account and contact",async()=>{
 expect(await markConversationUnread("org","me","current","message")).toBe(1);
 expect(m.ticket).toHaveBeenCalledWith({where:{id:"current",...where,mergedIntoId:null,isSpam:false},select:{senderEmail:true}});
 expect(m.message.mock.calls[0][0].where).toMatchObject({id:"message",ticket:{...where,senderEmail:"wa-group:group"},direction:{not:"INTERNAL"}});
 expect(m.write.mock.calls[0].slice(1)).toEqual(["org","me","current",at,"unread:message"]);
});
it("rejects an inaccessible conversation or message before changing another user's read state",async()=>{
 m.ticket.mockResolvedValueOnce(null);expect(await markConversationUnread("org","me","foreign","message")).toBeNull();expect(m.message).not.toHaveBeenCalled();
 m.message.mockResolvedValueOnce(null);expect(await markConversationUnread("org","me","current","foreign")).toBeNull();expect(m.write).not.toHaveBeenCalled();
});
it("clears a manual bookmark when the rendered message is read and keeps subsequent arrivals unread",async()=>{
 m.read.mockResolvedValue([{ticketId:"current",count:2}]);expect(await markConversationRead("org","me","current","message")).toBe(2);
 expect(m.write.mock.calls[0].slice(1)).toEqual(["org","me","current",at,"message"]);
 const sql=m.write.mock.calls[0][0].join("?");expect(sql).toContain("LIKE 'unread:%' OR");expect(sql).toContain('< (EXCLUDED."readAt", EXCLUDED."lastMessageId")');
});
it("counts a manual reminder even without inbound messages and scopes the count to the viewer/account",async()=>{
 m.read.mockResolvedValue([{ticketId:"current",count:1}]);expect((await unreadCounts("org","me","current")).get("current")).toBe(1);
 const query=m.read.mock.calls[0][0];expect(query.values).toEqual(expect.arrayContaining(["org","me",where.recipientEmail,"current"]));expect(query.sql).toContain("GREATEST(COUNT(m.id)");expect(query.sql).toContain('substring(r."lastMessageId" from 8)');
});
