import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), history: vi.fn(), transaction: vi.fn(), classify: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { serviceTicket: { findMany: m.find }, $transaction: m.transaction } }));
vi.mock("./classifier", () => ({ classifyAndRouteEmail: m.classify }));
import { rerouteGmailTickets } from "./reprocess";
beforeEach(() => { vi.resetAllMocks(); m.find.mockResolvedValue([]); m.transaction.mockImplementation(async (run) => run({ serviceTicket: { updateMany: m.update }, serviceTicketHistory: { create: m.history } })); });
it("fills only unlinked Gmail clients while protecting explicit client corrections",async()=>{await rerouteGmailTickets("org");expect(m.find.mock.calls[0][0].where).toMatchObject({organizationId:"org",source:"GMAIL",clientId:null,AND:[{history:{none:{type:{in:["MAILBOX_ARCHIVED","MAILBOX_TRASHED"]}}}}],history:{none:{userId:{not:null},type:{in:["CLIENT_CHANGED","EMAIL_IDENTITY_CONFIRMED"]}}}});});
it("rechecks manual edits and organization scope atomically before applying the responsible", async () => {
  m.find.mockResolvedValueOnce([{ id: "ticket", status: "NEW", updatedAt: new Date(), assignedToId: null, assignedAt: null, subject: "Boleto", messages: [{ fromEmail: "sender@test.com", subject: "Boleto", textBody: "Abismo", htmlBody: null, toEmails: [], ccEmails: [], attachments: [] }] }]);
  m.classify.mockResolvedValueOnce({ clientId: "client", assignedToId: "ap", area: "ACCOUNTS_PAYABLE", squad: null, confidence: 90, reason: "Boleto do cliente", isSpam: false, spamScore: 0 });
  m.update.mockResolvedValueOnce({ count: 1 });
  expect(await rerouteGmailTickets("org")).toEqual({ checked: 1, changed: 1 });
  expect(m.update.mock.calls[0][0]).toMatchObject({ where: { organizationId: "org", history:{none:{userId:{not:null},type:{in:["CLIENT_CHANGED","EMAIL_IDENTITY_CONFIRMED"]}}} }, data: { clientId:"client" } }); expect(m.history).toHaveBeenCalledOnce();
});

it("client identification never overwrites ownership, status or dates",async()=>{m.find.mockResolvedValueOnce([{id:"t",clientId:null,status:"WAITING_CUSTOMER",assignedToId:"original",assignedAt:new Date(),updatedAt:new Date(),subject:"Email",messages:[{fromEmail:"x@test.com",toEmails:[],ccEmails:[],attachments:[],textBody:"Email"}]}]);m.classify.mockResolvedValueOnce({clientId:"client",assignedToId:"different",area:"GENERAL",isSpam:false});m.update.mockResolvedValueOnce({count:1});await rerouteGmailTickets("org");const data=m.update.mock.calls[0][0].data;expect(data.clientId).toBe("client");expect(data).not.toHaveProperty("assignedToId");expect(data).not.toHaveProperty("status");expect(data).not.toHaveProperty("assignedAt");});

it('assigns only newly identified unowned tickets and preserves a manual removal of ownership',async()=>{const ticket={id:'t',clientId:null,status:'NEW',assignedToId:null,updatedAt:new Date(),subject:'Boleto',history:[],messages:[{fromEmail:'x@test.com',toEmails:[],ccEmails:[],attachments:[],textBody:'Email'}]};m.find.mockResolvedValue([ticket]);m.classify.mockResolvedValue({clientId:'client',assignedToId:'ap',area:'ACCOUNTS_PAYABLE',isSpam:false});m.update.mockResolvedValue({count:1});await rerouteGmailTickets('org');expect(m.update.mock.calls[0][0].data).toMatchObject({assignedToId:'ap',assignedAt:expect.any(Date)});m.find.mockResolvedValue([{...ticket,history:[{id:'manual-assignment'}]}]);await rerouteGmailTickets('org');expect(m.update.mock.calls[1][0].data).not.toHaveProperty('assignedToId');});
