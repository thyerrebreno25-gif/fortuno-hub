import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({policy:vi.fn(),policies:vi.fn(),account:vi.fn(),ticket:vi.fn(),closed:vi.fn(),client:vi.fn(),state:vi.fn(),previous:vi.fn(),invitation:vi.fn(),due:vi.fn(),update:vi.fn(),create:vi.fn(),send:vi.fn(),transaction:vi.fn(),message:vi.fn(),history:vi.fn(),lock:vi.fn(),query:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{whatsAppSurveyPolicy:{findUnique:m.policy,findMany:m.policies},whatsAppSurvey:{findUnique:m.invitation,findFirst:m.previous,findMany:m.due,updateMany:m.update},whatsAppSurveyClientState:{findUnique:m.state},serviceTicket:{findFirst:m.closed},client:{findFirst:m.client},$transaction:m.transaction,$queryRaw:m.query}}));
vi.mock("./survey-audience",()=>({surveyAudience:async()=>({clientId:"client"})}));
vi.mock("./account-scope",()=>({currentWhatsAppAccount:m.account}));
vi.mock("./server",()=>({getWhatsappTicket:m.ticket}));
vi.mock("./outgoing-context",()=>({outgoingContext:()=>({to:"5511"})}));
vi.mock("./uazapi-server",()=>({whatsappConnection:async()=>({}),sendUazapiText:m.send}));
import {processWhatsAppSurveys,scheduleSurveyForTicket} from "./surveys";
const now=new Date("2026-11-09T19:45:00Z");
beforeEach(()=>{vi.clearAllMocks();m.query.mockResolvedValue([]);m.policies.mockResolvedValue([]);m.policy.mockResolvedValue({enabled:true,activatedAt:new Date("2026-11-01T00:00:00Z"),cadenceDays:15,delayMinutes:30,message:"Avalie {{link}}"});m.account.mockResolvedValue({recipient:"wa-account:c:5511",where:{organizationId:"org",recipientEmail:"wa-account:c:5511"}});m.closed.mockResolvedValue(null);m.client.mockResolvedValue({id:"client"});m.state.mockResolvedValue(null);m.previous.mockResolvedValue(null);m.due.mockResolvedValue([{id:"s"}]);m.invitation.mockResolvedValue({id:"s",organizationId:"org",clientId:"client",ticketId:"t",status:"PENDING",destination:"wa-group:123@g.us",accountRecipient:"wa-account:c:5511",createdAt:now});m.ticket.mockResolvedValue({id:"t",clientId:"client",status:"RESOLVED",resolvedAt:new Date("2026-11-09T13:00:00Z"),recipientEmail:"wa-account:c:5511",senderEmail:"wa-group:123@g.us",messages:[]});m.update.mockResolvedValue({count:1});m.send.mockResolvedValue({messageId:"uazapi:5511:m",accountPhone:"5511",connectionId:"c",instanceId:"i"});m.transaction.mockImplementation(async fn=>fn({$executeRaw:m.lock,whatsAppSurveyPolicy:{findUnique:m.policy},whatsAppSurveyClientState:{findUnique:m.state},whatsAppSurvey:{findFirst:m.previous,create:m.create,updateMany:m.update},serviceMessage:{upsert:m.message},serviceTicket:{update:vi.fn()},serviceTicketHistory:{create:m.history}}));});
it("does not send when paused, the number changed, or a client reopened an interaction",async()=>{m.policy.mockResolvedValueOnce({enabled:false});await processWhatsAppSurveys(now);expect(m.send).not.toHaveBeenCalled();m.account.mockResolvedValueOnce({recipient:"wa-account:c:5522"});await processWhatsAppSurveys(now);expect(m.send).not.toHaveBeenCalled();m.closed.mockResolvedValueOnce({id:"new-call"});await processWhatsAppSurveys(now);expect(m.send).not.toHaveBeenCalled();});
it("requires a successful atomic claim before calling the provider",async()=>{m.update.mockResolvedValue({count:0});await processWhatsAppSurveys(now);expect(m.send).not.toHaveBeenCalled();});
it("sends one invitation without changing first response, assignment or preview timestamps",async()=>{await processWhatsAppSurveys(now);expect(m.send).toHaveBeenCalledTimes(1);expect(m.send.mock.calls[0][0]).toMatchObject({organizationId:"org",accountRecipient:"wa-account:c:5511",body:expect.stringMatching(/https:\/\/app.hubsuporte.shop\/satisfacao\/[A-Za-z0-9_-]{43}/)});expect(m.message.mock.calls[0][0].create.providerMetadata.type).toBe("WHATSAPP_SURVEY");expect(m.history.mock.calls[0][0].data.type).toBe("WHATSAPP_SURVEY_SENT");});
it("never retries an uncertain provider send automatically",async()=>{m.send.mockRejectedValueOnce(new Error("timeout"));await processWhatsAppSurveys(now);expect(m.update.mock.calls.at(-1)?.[0]).toMatchObject({where:{id:"s",status:"SENDING"},data:{status:"UNKNOWN"}});m.invitation.mockResolvedValueOnce({status:"UNKNOWN"});await processWhatsAppSurveys(now);expect(m.send).toHaveBeenCalledTimes(1);});
it("reschedules outside working hours without sending",async()=>{await processWhatsAppSurveys(new Date("2026-11-08T14:00:00Z"));expect(m.send).not.toHaveBeenCalled();expect(m.update.mock.calls.at(-1)?.[0].data.scheduledAt.toISOString()).toBe("2026-11-09T19:45:00.000Z");});
it("applies one client cooldown across different group or contact tickets",async()=>{m.closed.mockResolvedValue({id:"another-group",senderEmail:"wa-group:123@g.us",clientId:"client",client:{id:"client",name:"Cliente"},assignedTo:{id:"op",email:"op@test"},resolvedAt:now});m.previous.mockResolvedValue({status:"DECLINED",sentAt:new Date("2026-11-06T14:00:00Z"),createdAt:new Date("2026-11-06T13:00:00Z")});expect(await scheduleSurveyForTicket("another-group","org",now)).toBeNull();expect(m.previous.mock.calls[0][0].where).toMatchObject({organizationId:"org",AND:[{clientId:"client"},{OR:expect.any(Array)}]});expect(m.create).not.toHaveBeenCalled();});
it("queues only one linked group when multiple groups of the same client finish",async()=>{
 const ticket={id:"first-group",senderEmail:"wa-group:first@g.us",clientId:"client",client:{id:"client",name:"Cliente"},assignedTo:{id:"op",email:"op@test"},resolvedAt:now};
 m.closed.mockResolvedValueOnce(ticket).mockResolvedValueOnce({id:"selected-group",senderEmail:"wa-group:selected@g.us"}).mockResolvedValueOnce({...ticket,id:"second-group"}).mockResolvedValueOnce({id:"selected-group",senderEmail:"wa-group:selected@g.us"});
 m.create.mockImplementation(async({data})=>{m.previous.mockResolvedValue({id:"pending"});return {id:"pending",...data};});
 await scheduleSurveyForTicket("first-group","org",now);await scheduleSurveyForTicket("second-group","org",now);
 expect(m.create).toHaveBeenCalledOnce();expect(m.create.mock.calls[0][0].data).toMatchObject({clientId:"client",ticketId:"selected-group",destination:"wa-group:selected@g.us"});
 expect(m.closed.mock.calls[1][0]).toMatchObject({where:{clientId:"client",recipientEmail:"wa-account:c:5511",senderEmail:{startsWith:"wa-group:"}},orderBy:[{resolvedAt:"desc"},{id:"asc"}]});
 expect(m.lock.mock.calls.map(call=>call[1])).toEqual(["survey-audience:org","survey-audience:org"]);
});

it("cancels an already queued invitation if any client response is still inside thirty days",async()=>{
 m.previous.mockResolvedValueOnce({id:"answered-in-another-group"});
 await processWhatsAppSurveys(now);
 expect(m.send).not.toHaveBeenCalled();
 expect(m.update).toHaveBeenCalledWith(expect.objectContaining({where:{id:"s",status:"PENDING"},data:{status:"CANCELLED",error:"Intervalo mínimo entre pesquisas ainda não atingido."}}));
 const where=m.previous.mock.calls[0][0].where;
 expect(where).toMatchObject({organizationId:"org",id:{not:"s"},AND:expect.arrayContaining([{clientId:"client"}])});
 expect(where.AND[1].OR).toContainEqual(expect.objectContaining({status:"ANSWERED",OR:expect.arrayContaining([{answeredAt:{gt:new Date("2026-10-10T19:45:00Z")}}])}));
});
it("checks the thirty-day answer window when scheduling and while scanning eligible closures",async()=>{
 m.closed.mockResolvedValue({id:"t",senderEmail:"wa-group:123@g.us",clientId:"client",client:{id:"client",name:"Cliente"},assignedTo:{id:"op",email:"op@test"},resolvedAt:now});
 m.previous.mockResolvedValueOnce({id:"response"});
 expect(await scheduleSurveyForTicket("t","org",now)).toBeNull();expect(m.create).not.toHaveBeenCalled();
 expect(m.previous.mock.calls[0][0].where.AND[1].OR).toContainEqual(expect.objectContaining({status:"ANSWERED"}));
 m.policies.mockResolvedValueOnce([{organizationId:"org",enabled:true,activatedAt:new Date("2026-11-01"),cadenceDays:15}]);m.due.mockResolvedValueOnce([]);
 await processWhatsAppSurveys(now);
 expect(m.query.mock.calls[0][0].sql).toContain('COALESCE(s."answeredAt",s."sentAt",s."createdAt")>');
 expect(m.query.mock.calls[0][0].values).toContainEqual(new Date("2026-10-10T19:45:00Z"));
});
