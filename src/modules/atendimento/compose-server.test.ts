import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),query:vi.fn(),execute:vi.fn(),connection:vi.fn(),client:vi.fn(),token:vi.fn(),gmail:vi.fn(),ticket:vi.fn(),message:vi.fn(),attachment:vi.fn(),history:vi.fn(),bucket:vi.fn(),signed:vi.fn(),info:vi.fn(),download:vi.fn()}));
vi.mock("@/lib/prisma",()=>{const tx={serviceTicket:{upsert:m.ticket},serviceMessage:{upsert:m.message},serviceAttachment:{upsert:m.attachment},serviceTicketHistory:{upsert:m.history},$executeRaw:m.execute};return {prisma:{...tx,$queryRaw:m.query,emailConnection:{findFirst:m.connection},client:{findFirst:m.client},$transaction:(run:(tx:unknown)=>unknown)=>run(tx)}};});
vi.mock("./auth",()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission}));
vi.mock("./gmail/client",()=>({getValidAccessToken:m.token,gmailFetch:m.gmail,GmailApiError:class extends Error{constructor(public status:number){super("rejected");}}}));
vi.mock("./email-signatures/signature",()=>({buildEmailSignature:()=>({text:"Assinatura",html:"<b>Assinatura</b>",inlineImages:[]})}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:()=>({storage:{getBucket:m.bucket,from:()=>({createSignedUploadUrl:m.signed,info:m.info,download:m.download})}})}));
import {emailComposeAccess,sendNewEmail,prepareEmailAttachment} from "./compose-server";
const member={active:true,userId:"user",organizationId:"org",role:"OPERATOR",user:{name:"Ana",email:"ana@example.com"}} as Awaited<ReturnType<typeof emailComposeAccess>>;
const id="42cc1d67-045f-48dd-a689-646a58fb5301";
const draft={id,organizationId:"org",userId:"user",connectionId:"box",status:"DRAFT",attachments:[],payload:null,createdAt:new Date()};
const input={draftId:id,to:["to@example.com","other@example.com"],cc:["cc@example.com"],bcc:["hidden@example.com"],subject:"Reunião",content:[{tag:"b",children:[{text:"Olá"}]}]};
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue(member);m.permission.mockResolvedValue({canView:true,canCreate:true});m.query.mockResolvedValue([draft]);m.execute.mockResolvedValue(1);m.connection.mockResolvedValue({id:"box",email:"atendimento@example.com"});m.token.mockResolvedValue("private-token");m.gmail.mockResolvedValue({id:"sent",threadId:"new-thread"});m.ticket.mockResolvedValue({id:"ticket"});m.message.mockResolvedValue({id:"message"});m.bucket.mockResolvedValue({data:{public:false}});});
it("sends a new MIME message with To, Cc, Bcc and signature without reply-thread headers",async()=>{
 expect(await sendNewEmail(member,input)).toMatchObject({sent:true,ticketId:"ticket"});
 const sent=JSON.parse(m.gmail.mock.calls[0][2].body),mime=Buffer.from(sent.raw,"base64url").toString("utf8");
 expect(sent.threadId).toBeUndefined();expect(mime).toContain("To: to@example.com, other@example.com");expect(mime).toContain("Cc: cc@example.com");expect(mime).toContain("Bcc: hidden@example.com");expect(mime).toContain("Message-ID: <fortuno."+id+"@hub.fortunogestao.com.br>");expect(mime).toContain("Subject: =?UTF-8?B?");expect(mime).toContain("Assinatura");expect(mime).not.toContain("In-Reply-To");
 expect(m.connection.mock.calls[0][0].where).toMatchObject({id:"box",organizationId:"org",active:true});
 expect(JSON.stringify(m.message.mock.calls)).not.toContain("hidden@example.com");expect(JSON.stringify(m.ticket.mock.calls)).not.toContain("hidden@example.com");expect(JSON.stringify(m.history.mock.calls)).not.toContain("hidden@example.com");
});
it("allows operators to compose with create permission while refusing missing permission",async()=>{expect(await emailComposeAccess()).toMatchObject({role:"OPERATOR"});m.permission.mockResolvedValueOnce({canView:true,canCreate:false});await expect(emailComposeAccess()).rejects.toMatchObject({status:403});});
it("does not send an invalid recipient or a foreign draft",async()=>{await expect(sendNewEmail(member,{...input,to:["injected\nBcc:a@example.com"]})).rejects.toThrow();expect(m.gmail).not.toHaveBeenCalled();m.query.mockResolvedValueOnce([]);await expect(sendNewEmail(member,input)).rejects.toMatchObject({status:404});});
it("returns the confirmed result without resending a duplicate request",async()=>{m.query.mockResolvedValueOnce([{...draft,status:"SENT",ticketId:"already"}]);expect(await sendNewEmail(member,input)).toMatchObject({alreadySent:true,ticketId:"already"});expect(m.gmail).not.toHaveBeenCalled();});
it("uses an atomic claim before sending and refuses competing sends",async()=>{m.execute.mockResolvedValueOnce(0);await expect(sendNewEmail(member,input)).rejects.toMatchObject({code:"EMAIL_SEND_UNCONFIRMED"});expect(m.gmail).not.toHaveBeenCalled();});
it("never resends an uncertain request and reconciles the original Gmail message",async()=>{
 m.gmail.mockRejectedValueOnce(Error("network timeout"));await expect(sendNewEmail(member,input)).rejects.toMatchObject({code:"EMAIL_SEND_UNCONFIRMED"});
 const claim=m.execute.mock.calls[0][0],payload=JSON.parse(claim.values.find((v:unknown)=>typeof v==="string"&&v.startsWith('{"to":')));
 m.query.mockResolvedValueOnce([{...draft,status:"UNCONFIRMED",payload}]);m.gmail.mockResolvedValueOnce({messages:[{id:"confirmed"}]}).mockResolvedValueOnce({id:"confirmed",threadId:"thread"});
 expect(await sendNewEmail(member,input)).toMatchObject({sent:true});expect(m.gmail.mock.calls.filter(c=>c[1]==="/messages/send")).toHaveLength(1);expect(m.gmail.mock.calls[1][1]).toContain("rfc822msgid");
});
it("does not pretend a successful provider send failed in a way safe to resend when local persistence fails",async()=>{
 m.execute.mockResolvedValueOnce(1).mockRejectedValueOnce(Error("database"));await expect(sendNewEmail(member,input)).rejects.toMatchObject({code:"EMAIL_SEND_UNCONFIRMED"});
 expect(m.gmail.mock.calls.filter(c=>c[1]==="/messages/send")).toHaveLength(1);
});
it("prepares a private direct upload and scopes the prepared file to its owner",async()=>{
 m.signed.mockResolvedValue({data:{token:"upload-token"}});const result=await prepareEmailAttachment(member,{draftId:id,name:"Despesas.xls",size:1000});
 expect(result).toMatchObject({bucket:"email-outbox",mimeType:"application/vnd.ms-excel",path:expect.stringContaining("org/email-outbox/"+id+"/")});expect(m.gmail).not.toHaveBeenCalled();expect(m.execute.mock.calls[0][0].values).toContain("org");expect(m.execute.mock.calls[0][0].values).toContain("user");
});
it("validates actual uploaded size before sending a PDF",async()=>{
 const file={id:"file",path:"org/email-outbox/"+id+"/file",name:"fatura.pdf",mimeType:"application/pdf",size:8};m.query.mockResolvedValueOnce([{...draft,attachments:[file]}]);m.info.mockResolvedValue({data:{size:7}});
 await expect(sendNewEmail(member,{...input,attachmentIds:["file"]})).rejects.toThrow("Upload incompleto");expect(m.gmail).not.toHaveBeenCalled();
});
it("attaches a complete stored PDF to the MIME and local conversation",async()=>{
 const file={id:"file",path:"org/email-outbox/"+id+"/file",name:"fatura.pdf",mimeType:"application/pdf",size:8};m.query.mockResolvedValueOnce([{...draft,attachments:[file]}]);m.info.mockResolvedValue({data:{size:8}});m.download.mockResolvedValue({data:new Blob(["%PDF-123"])});
 expect(await sendNewEmail(member,{...input,attachmentIds:["file"]})).toMatchObject({sent:true});
 const mime=Buffer.from(JSON.parse(m.gmail.mock.calls[0][2].body).raw,"base64url").toString("utf8");expect(mime).toContain('filename="fatura.pdf"');expect(m.attachment.mock.calls[0][0].create.storagePath).toBe(file.path);
});
