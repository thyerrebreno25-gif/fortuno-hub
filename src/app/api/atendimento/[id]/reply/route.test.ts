
import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),ticket:vi.fn(),connection:vi.fn(),token:vi.fn(),gmail:vi.fn(),message:vi.fn(),update:vi.fn(),history:vi.fn()}));
vi.mock("@/modules/atendimento/auth",()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission,SERVICE_CENTER_MANAGER_ROLES:new Set(["MASTER","ADMIN"])}));
vi.mock("@/modules/atendimento/gmail/client",()=>({getValidAccessToken:m.token,gmailFetch:m.gmail}));
vi.mock("@/modules/atendimento/email-signatures/signature",()=>({buildEmailSignature:()=>null}));
vi.mock("@/lib/prisma",()=>({prisma:{serviceTicket:{findFirst:m.ticket},emailConnection:{findFirst:m.connection},$transaction:(fn:(tx:unknown)=>unknown)=>fn({serviceMessage:{create:m.message},serviceTicket:{update:m.update},serviceTicketHistory:{create:m.history},serviceAttachment:{create:vi.fn()}})}}));
import {POST} from "./route";
const source={threadId:"original-gmail-thread",payload:{headers:[{name:"Subject",value:"Reunião"},{name:"Message-ID",value:"<original@example.test>"},{name:"References",value:"<earlier@example.test>"}]}};
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({userId:"me",organizationId:"org",role:"MASTER",user:{name:"Ana",email:"ana@example.test"}});m.permission.mockResolvedValue({canEdit:true,canManage:true});m.ticket.mockResolvedValue({id:"ticket",source:"GMAIL",externalThreadId:"stale-thread",subject:"Reunião",senderEmail:"sender@example.test",assignedToId:"me",messages:[{externalMessageId:"original-gmail-message"}]});m.connection.mockResolvedValue({id:"connection",email:"atendimento@example.test"});m.token.mockResolvedValue("private-token");m.gmail.mockResolvedValueOnce(source).mockResolvedValueOnce({id:"sent",threadId:"original-gmail-thread"});m.message.mockResolvedValue({id:"stored"});});
const post=()=>{const body=new FormData();body.set("text","Olá, boa tarde");body.set("includeSignature","false");return POST(new Request("https://hub.test/api/atendimento/ticket/reply",{method:"POST",body}),{params:Promise.resolve({id:"ticket"})});};
it("replies in the original Gmail thread with exact UTF-8 subject and RFC references",async()=>{
 const response=await post();expect(response.status).toBe(200);
 const [token,path,request]=m.gmail.mock.calls[1];expect(token).toBe("private-token");expect(path).toBe("/messages/send");
 const sent=JSON.parse(request.body),mime=Buffer.from(sent.raw,"base64url").toString("utf8");
 expect(sent.threadId).toBe(source.threadId);expect(mime).toContain("Subject: =?UTF-8?B?UmV1bmnDo28=?=");expect(mime).toContain("In-Reply-To: <original@example.test>");expect(mime).toContain("References: <earlier@example.test> <original@example.test>");expect(mime).toContain("Olá, boa tarde");
 expect(m.ticket.mock.calls[0][0].where.organizationId).toBe("org");
});
it("does not silently start a separate email when the original Message-ID cannot be confirmed",async()=>{
 m.gmail.mockReset().mockResolvedValue({threadId:"original-gmail-thread",payload:{headers:[]}});
 expect((await post()).status).toBe(502);expect(m.gmail).toHaveBeenCalledOnce();expect(m.message).not.toHaveBeenCalled();
});
it("requires permission to reply before accessing the connected mailbox",async()=>{
 m.permission.mockResolvedValueOnce({canEdit:false});expect((await post()).status).toBe(403);expect(m.token).not.toHaveBeenCalled();expect(m.gmail).not.toHaveBeenCalled();
});
