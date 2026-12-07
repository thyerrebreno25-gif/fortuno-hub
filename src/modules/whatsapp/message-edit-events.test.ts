import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({transaction:vi.fn(),raw:vi.fn(),find:vi.fn(),update:vi.fn(),media:vi.fn(),ticket:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:m.transaction}}));
import {receiveMessageEdit} from "./message-edit-events";
import {normalizeUazapiEvent} from "./uazapi";
import type {whatsappConnection} from "./uazapi-server";
const connection={id:"c",phone:"5511",organizationId:"org",instanceId:"instance"} as NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>;
const timestamp=Date.parse("2026-12-07T18:12:00Z");
const message=normalizeUazapiEvent({EventType:"messages",message:{messageid:"edit-id",edited:"original",fromMe:true,chatid:"5522@s.whatsapp.net",text:"*Ana*\nCorrigida",messageTimestamp:timestamp}})!;
if(message.kind!=="messages")throw new Error("fixture");
const event=message;
const original={id:"hub",ticketId:"ticket",fromName:"Ana",fromEmail:"ana@example.test",textBody:"Original",providerMetadata:{},attachments:[]};
beforeEach(()=>{
 vi.resetAllMocks();m.raw.mockResolvedValue([{id:"c"}]);
 m.find.mockResolvedValueOnce({id:"hub"}).mockResolvedValueOnce(original).mockResolvedValueOnce({id:"hub"});
 m.transaction.mockImplementation(fn=>fn({$queryRaw:m.raw,serviceMessage:{findFirst:m.find,update:m.update},serviceAttachment:{updateMany:m.media},serviceTicket:{update:m.ticket}}));
});
it("updates only the original and preserves the author, send time, delivery and SLA",async()=>{
 await receiveMessageEdit(connection,event);
 expect(m.update).toHaveBeenCalledOnce();expect(m.update.mock.calls[0][0]).toEqual({where:{id:"hub"},data:{textBody:"Corrigida",providerMetadata:{providerEditedAt:new Date(timestamp).toISOString(),editedAt:new Date(timestamp).toISOString(),providerEditIds:["edit-id"]}}});
 expect(m.ticket.mock.calls[0][0].data).toEqual({updatedAt:expect.any(Date),snippet:"Corrigida"});
 expect(m.find.mock.calls[0][0].where).toMatchObject({direction:"OUTBOUND",ticket:{organizationId:"org",source:"WHATSAPP_API",senderEmail:"wa-contact:5522",recipientEmail:"wa-account:c:5511"}});
 expect(m.raw.mock.calls[1][0].join("")).toContain("FOR UPDATE");
});
it("does not overwrite a newer receipt, local edit or a deletion",async()=>{
 for(const metadata of [{providerEditedAt:new Date(timestamp+1000).toISOString()},{providerEditedAt:new Date(timestamp).toISOString()},{deletedAt:"now"}]){
  m.find.mockReset().mockResolvedValueOnce({id:"hub"}).mockResolvedValueOnce({...original,providerMetadata:metadata});
  await receiveMessageEdit(connection,event);expect(m.update).not.toHaveBeenCalled();
 }
 m.find.mockReset().mockResolvedValueOnce({id:"hub"}).mockResolvedValueOnce({...original,textBody:"Mais nova",providerMetadata:{editedAt:new Date(timestamp+1000).toISOString()}}).mockResolvedValueOnce({id:"hub"});
 await receiveMessageEdit(connection,event);expect(m.update.mock.calls[0][0].data).not.toHaveProperty("textBody");expect(m.ticket.mock.calls[0][0].data).not.toHaveProperty("snippet");
});
it("leaves missing originals to durable retry instead of treating edits as new messages",async()=>{
 m.find.mockReset().mockResolvedValue(null);await expect(receiveMessageEdit(connection,event)).rejects.toThrow("original");expect(m.update).not.toHaveBeenCalled();expect(m.ticket).not.toHaveBeenCalled();
});
it("ignores a replaced account and leaves unrelated conversations untouched",async()=>{
 m.raw.mockResolvedValueOnce([]);await receiveMessageEdit(connection,event);expect(m.find).not.toHaveBeenCalled();expect(m.update).not.toHaveBeenCalled();
});
it("handles incoming edits without stripping a customer's text or changing the queue",async()=>{
 await receiveMessageEdit(connection,{...event,fromMe:false,historical:true});
 expect(m.update.mock.calls[0][0].data.textBody).toBe("*Ana*\nCorrigida");expect(m.find.mock.calls[0][0].where.direction).toBe("INBOUND");
});
it("keeps the current sidebar preview when editing an older message",async()=>{
 m.find.mockReset().mockResolvedValueOnce({id:"hub"}).mockResolvedValueOnce(original).mockResolvedValueOnce({id:"newer"});
 await receiveMessageEdit(connection,event);expect(m.ticket.mock.calls[0][0].data).toEqual({updatedAt:expect.any(Date)});
});
it("recognizes later edits targeting an earlier edit ID",async()=>{
 await receiveMessageEdit(connection,{...event,edit:{targetId:"earlier-edit",timestamp}});
 expect(JSON.stringify(m.find.mock.calls[0][0])).toContain('"array_contains":["earlier-edit"]');
});
it("replaces HD media references without creating a bubble, erasing the caption or losing cached files",async()=>{
 m.find.mockReset().mockResolvedValueOnce({id:"hub"}).mockResolvedValueOnce({...original,attachments:[{id:"attachment"}]}).mockResolvedValueOnce({id:"hub"});
 await receiveMessageEdit(connection,{...event,media:{id:"owner:hd",name:"image",mimeType:"image/jpeg"}});
 expect(m.media).toHaveBeenCalledWith({where:{messageId:"hub"},data:{externalAttachmentId:"uazapi:instance:owner:hd",mimeType:"image/jpeg"}});
 expect(m.update.mock.calls[0][0].data).not.toHaveProperty("textBody");expect(m.update.mock.calls[0][0].data.providerMetadata).not.toHaveProperty("editedAt");
});
