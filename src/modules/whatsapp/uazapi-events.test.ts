import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ edit:vi.fn(), upsert: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), update: vi.fn(), check: vi.fn(), message:vi.fn(), raw:vi.fn(), ticket:vi.fn() }));
vi.mock("./message-edit-events",()=>({receiveMessageEdit:m.edit}));
vi.mock("@/lib/prisma", () => ({ prisma: {serviceMessage:{findFirst:m.message},serviceTicket:{updateMany:m.ticket},$executeRaw:m.raw, whatsAppWebhookInbox: { upsert: m.upsert, updateMany: m.updateMany, findMany: m.findMany, update: m.update } } }));
vi.mock("./uazapi-server", () => ({ checkConnection: m.check }));
vi.mock("./server", () => ({ resolveWhatsappRouting: vi.fn() }));
vi.mock("@/modules/atendimento/routing/classifier", () => ({ classifyAndRouteEmail: vi.fn() }));
import { advancesDelivery, drainUazapiInbox, enqueueUazapiEvent, receiveMessage } from "./uazapi-events";
import type { whatsappConnection } from "./uazapi-server";
const connection = { id: "c", organizationId: "org", instanceId: "i" } as NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>;
beforeEach(() => { vi.clearAllMocks(); m.upsert.mockResolvedValue({}); m.updateMany.mockResolvedValue({ count: 1 }); m.update.mockResolvedValue({}); m.findMany.mockResolvedValue([]); });
describe("Durable Uazapi inbox", () => {
  it("keeps separate edit versions of the same envelope without losing normal redelivery deduplication",async()=>{
    const event={kind:"messages" as const,id:"m",apiId:"m",chatId:"123@g.us",group:true,fromMe:true,wasSentByApi:true,senderName:"",chatName:"",sender:"",body:"a",timestamp:1,media:null};
    await enqueueUazapiEvent(connection,event);
    await enqueueUazapiEvent(connection,{...event,edit:{targetId:"m",timestamp:2},body:"b"});
    await enqueueUazapiEvent(connection,{...event,edit:{targetId:"m",timestamp:3},body:"c"});
    expect(new Set(m.upsert.mock.calls.map(([input])=>input.where.id)).size).toBe(3);
  });
  it("routes live and historical edits before the tracked send or legacy echo paths",async()=>{
    const event={kind:"messages" as const,id:"edit",apiId:"edit",chatId:"123@g.us",group:true,fromMe:true,wasSentByApi:true,trackingId:"wa-text:original",senderName:"",chatName:"",sender:"",body:"changed",timestamp:2,media:null,edit:{targetId:"original",timestamp:2}};
    await receiveMessage({...connection,phone:"5511"},event);await receiveMessage({...connection,phone:"5511"},{...event,historical:true});
    expect(m.edit).toHaveBeenCalledTimes(2);expect(m.message).not.toHaveBeenCalled();expect(m.raw).not.toHaveBeenCalled();
  });
  it("uses the same id for redelivery even if the text or timestamp changed", async () => {
    const event = { kind: "messages" as const, id: "m", apiId: "m", chatId: "123@lid", group: false, fromMe: false, wasSentByApi: false, senderName: "", chatName: "", sender: "", body: "a", timestamp: 1, media: null };
    await enqueueUazapiEvent(connection, event); await enqueueUazapiEvent(connection, { ...event, body: "b", timestamp: 2 });
    expect(m.upsert.mock.calls[0][0].where).toEqual(m.upsert.mock.calls[1][0].where);
    expect(m.upsert.mock.calls[0][0].update).toEqual({});
  });
  it("does not process an event already claimed by another worker", async () => {
    m.findMany.mockResolvedValue([{ id: "e", connection, payload: { instanceId: "i", event: { kind: "connection" } }, status: "PENDING", attempts: 0 }]); m.updateMany.mockResolvedValue({ count: 0 });
    await drainUazapiInbox(); expect(m.check).not.toHaveBeenCalled(); expect(m.update).not.toHaveBeenCalled();
  });
  it("discards an event from a replaced instance", async () => {
    m.findMany.mockResolvedValue([{ id: "e", connection, payload: { instanceId: "old", event: { kind: "connection" } }, status: "PENDING", attempts: 0, eventType: "connection" }]);
    await drainUazapiInbox(); expect(m.check).not.toHaveBeenCalled(); expect(m.update.mock.calls[0][0].data.status).toBe("COMPLETED");
  });
  it("retains failed events for another attempt without exposing provider errors", async () => {
    m.findMany.mockResolvedValue([{ id: "e", connection, payload: { instanceId: "i", event: { kind: "connection" } }, status: "PENDING", attempts: 0 }]); m.check.mockRejectedValueOnce(new Error("private provider detail"));
    await drainUazapiInbox(); expect(m.update.mock.calls[0][0].data.status).toBe("FAILED"); expect(JSON.stringify(m.update.mock.calls)).not.toContain("private provider detail");
  });
  it("does not downgrade delivery receipts arriving out of order", () => {
    expect(advancesDelivery("read", "delivered")).toBe(false); expect(advancesDelivery("delivered", "failed")).toBe(false); expect(advancesDelivery("accepted", "read")).toBe(true); expect(advancesDelivery("failed", "delivered")).toBe(true);
  });
});

it("discards queued messages from a different physical phone even if the instance id is reused",async()=>{
 m.findMany.mockResolvedValue([{id:"old",connection:{...connection,phone:"new-number"},payload:{instanceId:"i",accountPhone:"old-number",event:{kind:"messages"}},eventType:"messages",status:"PENDING",attempts:0}]);
 await drainUazapiInbox();expect(m.update.mock.calls[0][0].data.status).toBe("COMPLETED");expect(m.check).not.toHaveBeenCalled();
});
it("uses different delivery keys when the same instance connects another number",async()=>{
 const event={kind:"connection" as const,eventId:"same",status:"connected"};await enqueueUazapiEvent({...connection,phone:"old"},event);await enqueueUazapiEvent({...connection,phone:"new"},event);expect(m.upsert.mock.calls[0][0].where.id).not.toBe(m.upsert.mock.calls[1][0].where.id);
});

it("attaches customer reactions to their original message without creating calls or unread messages",async()=>{
 m.message.mockResolvedValueOnce({id:"message",ticketId:"ticket",providerMetadata:{}});
 m.findMany.mockResolvedValueOnce([{id:"reaction-event",connection:{...connection,phone:"5511"},payload:{instanceId:"i",accountPhone:"5511",event:{kind:"reaction",id:"reaction",targetId:"original",chatId:"5522@s.whatsapp.net",sender:"5522@s.whatsapp.net",senderName:"Cliente",emoji:"👍",fromMe:false,timestamp:Date.now()}},status:"PENDING",attempts:0,eventType:"reaction"}]);
 await drainUazapiInbox();expect(m.raw).toHaveBeenCalledTimes(1);expect(m.ticket.mock.calls[0][0].data).toEqual({updatedAt:expect.any(Date)});expect(m.update.mock.calls.at(-1)?.[0].data.status).toBe("COMPLETED");expect(m.message.mock.calls[0][0].where.ticket).toMatchObject({organizationId:"org",recipientEmail:"wa-account:c:5511",senderEmail:"wa-contact:5522"});
});

it("retains original content when a deletion arrives and isolates the connected phone",async()=>{
 m.findMany.mockResolvedValueOnce([{id:"deleted-event",connection:{...connection,phone:"5511"},payload:{instanceId:"i",accountPhone:"5511",event:{kind:"messages_update",ids:["original"],status:"deleted",timestamp:Date.now()}},status:"PENDING",attempts:0,eventType:"messages_update"}]);
 await drainUazapiInbox();expect(m.raw).toHaveBeenCalledOnce();const sql=m.raw.mock.calls[0][0];expect(sql.strings.join("")).toContain("'{deletedAt}'");expect(sql.strings.join("")).not.toContain('"textBody"=');expect(sql.values).toContain("wa-account:c:5511");expect(m.update.mock.calls.at(-1)?.[0].data.status).toBe("COMPLETED");
});

it("retries a reaction when it arrives before its original message has been saved",async()=>{
 m.message.mockResolvedValueOnce(null);
 m.findMany.mockResolvedValueOnce([{id:"r",connection:{...connection,phone:"5511"},payload:{instanceId:"i",accountPhone:"5511",event:{kind:"reaction",id:"r",targetId:"original",chatId:"5522@s.whatsapp.net",sender:"5522@s.whatsapp.net",senderName:"Cliente",emoji:"👍",fromMe:false,timestamp:Date.now()}},status:"PENDING",attempts:0,eventType:"reaction"}]);
 await drainUazapiInbox();expect(m.update.mock.calls.at(-1)?.[0].data.status).toBe("FAILED");expect(m.raw).not.toHaveBeenCalled();
});
it("finds reaction targets saved under a legacy instance id or the API message id",async()=>{
 m.message.mockResolvedValueOnce({id:"original",ticketId:"t",providerMetadata:{}});
 m.findMany.mockResolvedValueOnce([{id:"r",connection:{...connection,phone:"5511"},payload:{instanceId:"i",accountPhone:"5511",event:{kind:"reaction",id:"r",targetId:"original",chatId:"5522@s.whatsapp.net",sender:"5522@s.whatsapp.net",senderName:"Cliente",emoji:"",fromMe:false,timestamp:Date.now()}},status:"PENDING",attempts:0,eventType:"reaction"}]);
 await drainUazapiInbox();expect(m.message.mock.calls[0][0].where.OR).toContainEqual({externalMessageId:{in:["uazapi:5511:original","uazapi:i:original"]}});expect(m.message.mock.calls[0][0].where.OR).toContainEqual({providerMetadata:{path:["apiMessageId"],equals:"original"}});expect(m.raw).toHaveBeenCalledOnce();expect(m.update.mock.calls.at(-1)?.[0].data.status).toBe("COMPLETED");
});
