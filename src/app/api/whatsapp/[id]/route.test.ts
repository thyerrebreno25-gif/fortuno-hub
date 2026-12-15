vi.mock("@/modules/whatsapp/realtime-server",()=>({queueWhatsAppChange:vi.fn(),publishWhatsAppChange:vi.fn(async()=>true),whatsappRealtimeTopic:vi.fn(()=>"test-topic")}));
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/modules/whatsapp/uazapi-events",()=>({repairCallPlaceholders:vi.fn()}));
const m = vi.hoisted(() => ({ role: "MASTER", identities: new Map<string, unknown>(), current: {} as Record<string, unknown>, sent: vi.fn(), recorded: vi.fn(), finalized: vi.fn(), created: vi.fn(), updated: vi.fn(), history: vi.fn(), assignee: vi.fn(), read:vi.fn(), target:vi.fn() }));
vi.mock("@/modules/atendimento/auth", () => ({ getServiceCenterMember: async () => ({ organizationId: "org", role: m.role, userId: "operator", user: { id: "operator", name: "Isabella Lago", email: "operator@test" } }), getWhatsAppPermission: async () => ({ canView: true, canEdit: true, canManage: m.role === "MASTER" }), SERVICE_CENTER_MANAGER_ROLES: new Set(["MASTER"]) }));
vi.mock("@/modules/whatsapp/account-scope",()=>({currentWhatsAppAccount:async()=>({recipient:"wa-account:c:5511",connection:{phone:"5511"}})}));
vi.mock("@/modules/whatsapp/conversation-read",()=>({readWhatsAppConversation:m.read,ConversationCursorError:Error}));
vi.mock("@/modules/whatsapp/reply-target",()=>({findReplyTarget:m.target,ReplyTargetError:class extends Error{constructor(message:string,public status=404){super(message);}}}));
vi.mock("@/modules/whatsapp/reopen",()=>({reopenWhatsAppCall:async()=>"new-call",ReopenWhatsAppError:Error}));
vi.mock("@/modules/whatsapp/server", () => ({ getWhatsappTicket: async () => m.current, resolveWhatsappTicketId: async (id: string) => id, eligibleWhatsappResponsible: m.assignee }));
vi.mock("@/modules/whatsapp/text-outbox",()=>({sendRecordedText:m.recorded,TextOutboxError:class extends Error{constructor(message:string,public status=409){super(message);}}}));
vi.mock("@/modules/whatsapp/uazapi-server", () => ({ whatsappConnection: async () => ({ id: "c", phone: "5511", instanceId: "instance", status:"CONNECTED", webhookConfiguredAt:new Date() }), sendUazapiText: m.sent }));
vi.mock("@/modules/whatsapp/transfer", () => ({ transferWhatsappTicket: vi.fn(), WhatsAppTransferError: Error }));
vi.mock("@/modules/whatsapp/merge", () => ({ chatLock: () => "lock" }));
vi.mock("@/lib/prisma", () => {
  const db = { client: { findFirst: async () => ({ id: "client", serviceSquad: null }) }, clientWhatsAppIdentity: { upsert: async (args: { where: { organizationId_clientId_kind_externalId: Record<string, string> }; create: unknown }) => { m.identities.set(JSON.stringify(args.where.organizationId_clientId_kind_externalId), args.create); } }, serviceTicket: { updateMany: m.finalized, update: m.updated, findFirst: async () => m.current }, serviceTicketHistory: { create: m.history }, serviceMessage: { create: m.created }, $executeRaw: vi.fn() };
  return { prisma: { ...db, $transaction: async (value: ((tx: typeof db) => unknown) | unknown[]) => typeof value === "function" ? value(db) : Promise.all(value) } };
});
import { GET, PATCH } from "./route";
beforeEach(() => { vi.clearAllMocks(); m.recorded.mockResolvedValue({ticketId:"ticket",messageId:"recorded",confirmed:true}); m.finalized.mockResolvedValue({count:1}); m.role="MASTER"; m.identities.clear(); m.current = { id: "ticket", organizationId: "org", source: "WHATSAPP_API", status: "NEW", senderEmail: "wa-group:group@g.us", senderName: "Grupo", recipientEmail: "wa-account:c:5511", assignedToId: null, messages: [], routingArea: "GENERAL" }; m.read.mockImplementation(async()=>m.current); m.assignee.mockResolvedValue(null); m.sent.mockResolvedValue({ messageId: "uazapi:5511:m", connectionId: "c", accountPhone: "5511", instanceId: "instance" }); });
const patch = (body: unknown) => PATCH(new Request("https://hub.test/api/whatsapp/ticket", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "ticket" }) });
it("preserves multiple group and contact identities when linking the same client", async () => {
  for (const address of ["wa-group:one@g.us", "wa-group:two@g.us", "wa-contact:551100000001", "wa-contact:551100000002"]) { m.current.senderEmail = address; expect((await patch({ action: "client", clientId: "client" })).status).toBe(200); }
  expect(m.identities.size).toBe(4);
});
it("sends the logged-in operator's signature while retaining the operator as the message author", async () => {
  m.current.assignedToId="operator";
  expect((await patch({ action: "reply", content: "Essa não foi efetuada." })).status).toBe(200);
  expect(m.recorded.mock.calls[0][0]).toMatchObject({wireBody:"*Isabella Lago*\nEssa não foi efetuada.",content:"Essa não foi efetuada.",actor:{userId:"operator",user:{name:"Isabella Lago"}}});
  expect(m.created).not.toHaveBeenCalled();
});
it("stores a private comment without sending to Uazapi, assigning the call or recording a customer response",async()=>{
  expect((await patch({action:"comment",content:"Conferir com o financeiro."})).status).toBe(200);
  expect(m.sent).not.toHaveBeenCalled();expect(m.recorded).not.toHaveBeenCalled();
  expect(m.created.mock.calls[0][0].data).toMatchObject({direction:"INTERNAL",toEmails:[],textBody:"Conferir com o financeiro.",fromName:"Isabella Lago",providerMetadata:{accountPhone:"5511",type:"WHATSAPP_COMMENT"}});
  expect(m.updated.mock.calls[0][0].data).not.toHaveProperty("firstResponseAt");
  expect(m.updated.mock.calls[0][0].data).not.toHaveProperty("lastMessageAt");
  expect(m.updated.mock.calls[0][0].data).not.toHaveProperty("assignedToId");
});
it("rejects blank or oversized private comments",async()=>{
  expect((await patch({action:"comment",content:"   "})).status).toBe(400);
  expect((await patch({action:"comment",content:"x".repeat(5001)})).status).toBe(400);
  expect(m.created).not.toHaveBeenCalled();expect(m.sent).not.toHaveBeenCalled();expect(m.recorded).not.toHaveBeenCalled();
});
it("requires the current user's ownership even for a master before any outgoing send",async()=>{
  for(const assignedToId of [null,"another-operator"]){m.current.assignedToId=assignedToId;expect((await patch({action:"reply",content:"Mensagem"})).status).toBe(403);}
  expect(m.sent).not.toHaveBeenCalled();expect(m.recorded).not.toHaveBeenCalled();expect(m.created).not.toHaveBeenCalled();
});
it("allows internal comments in another collaborator's conversation without transferring it",async()=>{
  m.role="OPERATOR"; m.current.assignedToId="another-operator";
  expect((await patch({action:"comment",content:"Observação para a equipe"})).status).toBe(200);
  expect(m.sent).not.toHaveBeenCalled();expect(m.recorded).not.toHaveBeenCalled();expect(m.created.mock.calls[0][0].data.direction).toBe("INTERNAL");expect(m.updated.mock.calls[0][0].data).not.toHaveProperty("assignedToId");
});

it("serves the lean authorized conversation snapshot without public caching",async()=>{
 const response=await GET(new Request("https://hub.test/api/whatsapp/ticket?before=older"),{params:Promise.resolve({id:"ticket"})});
 expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("private, no-store");
 expect(m.read).toHaveBeenCalledWith("ticket","org","older",expect.objectContaining({recipient:"wa-account:c:5511"}),false);
});
it("blocks client roles before reading conversation contents",async()=>{
 m.role="CLIENT";expect((await GET(new Request("https://hub.test/api/whatsapp/ticket"),{params:Promise.resolve({id:"ticket"})})).status).toBe(403);expect(m.read).not.toHaveBeenCalled();
});

it("opens a finalized call through the authorized action and returns the actual active id",async()=>{m.current.status="RESOLVED";expect((await patch({action:"reopen"})).status).toBe(200);expect(m.read).toHaveBeenCalledWith("new-call","org");expect(m.sent).not.toHaveBeenCalled();expect(m.recorded).not.toHaveBeenCalled();});

it("quotes the selected old message rather than the latest inbound and records its safe hub reference",async()=>{
 m.current.assignedToId="operator";m.target.mockResolvedValueOnce({providerId:"yesterday-id",quote:{id:"old-hub-id"}});
 expect((await patch({action:"reply",content:"Segue a confirmação",replyToMessageId:"old-hub-id"})).status).toBe(200);
 expect(m.target).toHaveBeenCalledWith(m.current,"old-hub-id");expect(m.recorded.mock.calls[0][0]).toMatchObject({replyProviderId:"yesterday-id",replyToMessageId:"old-hub-id"});
});
it("does not send when the selected original cannot be validated",async()=>{
 m.current.assignedToId="operator";m.target.mockRejectedValueOnce(new Error("not in this chat"));expect((await patch({action:"reply",content:"Resposta",replyToMessageId:"foreign"})).status).toBe(500);expect(m.sent).not.toHaveBeenCalled();expect(m.recorded).not.toHaveBeenCalled();
});


it("records who actually finalized the call and an internal timeline note atomically",async()=>{
 m.current.assignedToId="operator";
 expect((await patch({action:"finalize"})).status).toBe(200);
 expect(m.finalized.mock.calls[0][0]).toMatchObject({where:{id:"ticket",organizationId:"org",assignedToId:"operator"},data:{status:"RESOLVED",resolvedById:"operator"}});
 expect(m.created.mock.calls[0][0].data).toMatchObject({ticketId:"ticket",direction:"INTERNAL",toEmails:[],fromName:"Isabella Lago",providerMetadata:{type:"WHATSAPP_RESOLVED",finalizedById:"operator",accountPhone:"5511"}});
 expect(m.created.mock.calls[0][0].data.textBody).toContain("por Isabella Lago.");expect(m.sent).not.toHaveBeenCalled();expect(m.recorded).not.toHaveBeenCalled();
});
it("does not create a closure note if ownership changed during finalization",async()=>{
 m.current.assignedToId="operator";m.finalized.mockResolvedValueOnce({count:0});
 expect((await patch({action:"finalize"})).status).toBe(409);expect(m.created).not.toHaveBeenCalled();expect(m.history).not.toHaveBeenCalled();
});
it("returns the preserved conversation with a warning when dispatch has an uncertain result",async()=>{
 m.current.assignedToId="operator";m.recorded.mockResolvedValueOnce({ticketId:"ticket",messageId:"intent",confirmed:false});
 const response=await patch({action:"reply",content:"Texto",requestId:"d6a04b95-7ed1-4720-8b93-a20490e89d71"});
 expect(response.status).toBe(202);expect(await response.json()).toMatchObject({ticket:{id:"ticket"},messageId:"intent",sendWarning:expect.stringContaining("preservado")});
 expect(m.recorded.mock.calls[0][0].requestId).toBe("d6a04b95-7ed1-4720-8b93-a20490e89d71");
});
it("rejects malformed request ids before recording or dispatching",async()=>{
 m.current.assignedToId="operator";for(const requestId of ["------------------------------------",{},"d6a04b95-7ed1-4720-8b93-a20490e89d71-extra"])expect((await patch({action:"reply",content:"Texto",requestId})).status).toBe(400);
 expect(m.recorded).not.toHaveBeenCalled();expect(m.sent).not.toHaveBeenCalled();
});
