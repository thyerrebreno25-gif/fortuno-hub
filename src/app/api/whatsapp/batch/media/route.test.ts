import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),account:vi.fn(),ticket:vi.fn(),count:vi.fn(),create:vi.fn(),bucket:vi.fn(),createBucket:vi.fn(),upload:vi.fn()}));
vi.mock("@/modules/atendimento/auth",()=>({getServiceCenterMember:m.member,getWhatsAppPermission:m.permission}));
vi.mock("@/modules/whatsapp/account-scope",()=>({currentWhatsAppAccount:m.account}));
vi.mock("@/lib/prisma",()=>({prisma:{serviceTicket:{findFirst:m.ticket},serviceTicketHistory:{count:m.count,create:m.create}}}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:()=>({storage:{getBucket:m.bucket,createBucket:m.createBucket,from:()=>({createSignedUploadUrl:m.upload})}})}));
import {POST} from "./route";
const input={ticketId:"t",name:"aviso.png",size:200},post=(body:unknown=input)=>POST(new Request("https://hub.test/api/whatsapp/batch/media",{method:"POST",body:JSON.stringify(body)}));
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({organizationId:"org",userId:"me",role:"OPERATOR"});m.permission.mockResolvedValue({canView:true,canEdit:true});m.account.mockResolvedValue({recipient:"account",where:{organizationId:"org",recipientEmail:"account"}});m.ticket.mockResolvedValue({id:"t"});m.count.mockResolvedValue(0);m.bucket.mockResolvedValue({data:{public:false}});m.upload.mockResolvedValue({data:{token:"upload-token"}});m.create.mockResolvedValue({id:"draft"});});
it.each([null,{organizationId:"org",userId:"client",role:"CLIENT"}])("denies non-staff upload preparation",async member=>{
 m.member.mockResolvedValue(member);expect((await post()).status).toBe(403);expect(m.upload).not.toHaveBeenCalled();
});
it("requires editing permission and the current physical WhatsApp account",async()=>{
 m.permission.mockResolvedValueOnce({canView:true,canEdit:false});expect((await post()).status).toBe(403);
 m.account.mockResolvedValueOnce({recipient:null});expect((await post()).status).toBe(409);expect(m.upload).not.toHaveBeenCalled();
});
it("accepts staff even without assuming the selected conversation and scopes it to an active client",async()=>{
 const response=await post();expect(response.status).toBe(200);const body=await response.json();
 expect(body).toMatchObject({uploadId:"draft",bucket:"whatsapp-attachments",mimeType:"image/png",token:"upload-token"});expect(body.path).toMatch(new RegExp("^org/t/broadcast/[^/]+/aviso[.]png$"));
 const where=m.ticket.mock.calls[0][0].where;expect(where).toMatchObject({organizationId:"org",recipientEmail:"account",id:"t",client:{active:true},isSpam:false});expect(where).not.toHaveProperty("assignedToId");
 expect(m.create.mock.calls[0][0].data).toMatchObject({userId:"me",ticketId:"t",type:"WHATSAPP_BROADCAST_UPLOAD",metadata:{name:"aviso.png",size:200,accountRecipient:"account"}});
});
it("blocks unavailable recipients, unsupported files, excessive size and rate limits before issuing upload tokens",async()=>{
 m.ticket.mockResolvedValueOnce(null);expect((await post()).status).toBe(409);
 expect((await post({...input,name:"document.pdf"})).status).toBe(400);expect((await post({...input,size:5*1024*1024+1})).status).toBe(400);
 m.count.mockResolvedValueOnce(100);expect((await post()).status).toBe(429);expect(m.upload).not.toHaveBeenCalled();
});
it("refuses a public bucket and surfaces storage failure without creating a draft",async()=>{
 m.bucket.mockResolvedValueOnce({data:{public:true}});expect((await post()).status).toBe(503);
 m.upload.mockResolvedValueOnce({error:{message:"private detail"}});const response=await post();expect(response.status).toBe(503);expect(await response.text()).not.toContain("private detail");expect(m.create).not.toHaveBeenCalled();
});
