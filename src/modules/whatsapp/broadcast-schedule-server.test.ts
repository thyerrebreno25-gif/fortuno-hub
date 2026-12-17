import {beforeEach,afterEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({account:vi.fn(),raw:vi.fn(),execute:vi.fn(),count:vi.fn(),tickets:vi.fn(),create:vi.fn(),update:vi.fn(),deliveries:vi.fn(),first:vi.fn(),media:vi.fn()}));
vi.mock("./broadcast-media",()=>({resolveBroadcastAttachment:m.media}));
vi.mock("./account-scope",()=>({currentWhatsAppAccount:m.account}));
vi.mock("@/lib/prisma",()=>{const tx={$queryRaw:m.raw,$executeRaw:m.execute,serviceTicket:{findMany:m.tickets},whatsAppBatchDelivery:{count:m.count,createMany:m.create,updateMany:m.update,findMany:m.deliveries,findFirst:m.first}};return {prisma:{...tx,$transaction:(fn:(tx:unknown)=>unknown)=>fn(tx)}};});
import {scheduleBroadcast,changeBroadcastSchedule,listBroadcastSchedules,broadcastScheduleDetails} from "./broadcast-schedule-server";
const actor={organizationId:"org",userId:"operator",role:"OPERATOR"},id="5d28aa69-d6a3-48ba-a1dd-384084f33a9a";
const input={id,name:"Todos os clientes",content:"Aviso da equipe",scheduledAt:"2026-11-26T18:00:00.000Z",recipients:Array.from({length:75},(_,i)=>({clientId:"c"+i,ticketId:"t"+i}))};
const job=()=>({...input,body:input.content,organizationId:"org",userId:"operator",accountRecipient:"account",status:"SCHEDULED",scheduledAt:new Date(input.scheduledAt),recipients:input.recipients.map(r=>({...r,address:"wa-contact:"+r.ticketId})),acknowledgedIds:[]});
beforeEach(()=>{vi.resetAllMocks();vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-26T15:00Z"));m.account.mockResolvedValue({recipient:"account",where:{organizationId:"org",recipientEmail:"account",source:"WHATSAPP_API"}});m.raw.mockResolvedValue([]);m.count.mockResolvedValue(0);m.execute.mockResolvedValue(1);m.tickets.mockResolvedValue(input.recipients.map(r=>({id:r.ticketId,clientId:r.clientId,senderEmail:"wa-contact:"+r.ticketId,senderName:r.clientId,subject:r.clientId,mergedIntoId:null,isSpam:false,status:"RESOLVED",client:{name:r.clientId,active:true}})));m.deliveries.mockResolvedValue([]);});
afterEach(()=>vi.useRealTimers());
it("persists 75 recipients, a frozen message and future time without dispatching anything",async()=>{
 const result=await scheduleBroadcast(actor,input);expect(result.status).toBe("SCHEDULED");expect(m.create.mock.calls[0][0].data).toHaveLength(75);expect(m.create.mock.calls[0][0].data[0]).toMatchObject({organizationId:"org",userId:"operator",batchId:id,body:input.content,accountRecipient:"account"});
 expect(m.tickets.mock.calls[0][0].where).toMatchObject({organizationId:"org",recipientEmail:"account",source:"WHATSAPP_API"});expect(m.tickets.mock.calls[0][0].where).not.toHaveProperty("assignedToId");
 const insert=m.execute.mock.calls.find(c=>c[0].sql?.includes("INSERT INTO"))![0];expect(insert.sql).toContain('"WhatsAppBroadcastSchedule"');expect(insert.values).toContain(input.content);expect(insert.values.some((v:unknown)=>typeof v==="string"&&v.includes('"address"'))).toBe(true);
});
it("returns the same scheduled intent after a lost response, including after its due time",async()=>{
 m.raw.mockResolvedValueOnce([job()]);vi.setSystemTime(new Date("2026-11-26T19:00Z"));expect((await scheduleBroadcast(actor,input)).id).toBe(id);expect(m.create).not.toHaveBeenCalled();
 m.raw.mockResolvedValueOnce([job()]);await expect(scheduleBroadcast(actor,{...input,content:"Changed"})).rejects.toMatchObject({status:409});
});
it("deduplicates identical scheduling intents even if a retry uses a different request ID",async()=>{
 m.raw.mockResolvedValueOnce([]).mockResolvedValueOnce([job()]);expect((await scheduleBroadcast(actor,{...input,id:"another-id"})).id).toBe(id);expect(m.create).not.toHaveBeenCalled();
});
it("rejects past times, unavailable accounts, changed client links and duplicate physical destinations atomically",async()=>{
 await expect(scheduleBroadcast(actor,{...input,scheduledAt:"2026-11-26T14:00Z"})).rejects.toMatchObject({status:400});
 m.account.mockResolvedValueOnce({recipient:null});await expect(scheduleBroadcast(actor,input)).rejects.toMatchObject({status:409});
 m.tickets.mockResolvedValueOnce([]);await expect(scheduleBroadcast(actor,input)).rejects.toMatchObject({status:409});
 const tickets=input.recipients.map(r=>({id:r.ticketId,clientId:r.clientId,senderEmail:"wa-contact:55119999",senderName:"Grupo",subject:"Grupo",mergedIntoId:null,isSpam:false,status:"NEW",client:{name:r.clientId,active:true}}));m.tickets.mockResolvedValueOnce(tickets);await expect(scheduleBroadcast(actor,input)).rejects.toMatchObject({status:409});expect(m.create).not.toHaveBeenCalled();
});
it("cancels only pending recipients while preserving sent and uncertain outcomes",async()=>{
 m.raw.mockResolvedValueOnce([{...job(),status:"RUNNING"}]);expect(await changeBroadcastSchedule(actor,id,"cancel")).toEqual({status:"CANCELLED"});expect(m.update.mock.calls[0][0]).toMatchObject({where:{organizationId:"org",userId:"operator",batchId:id,status:"PENDING"},data:{status:"CANCELLED"}});expect(m.execute.mock.calls[0][0].sql).toContain('"leaseId"=NULL');
});
it("acknowledges uncertain recipients on resume and never makes them pending again",async()=>{
 m.raw.mockResolvedValueOnce([{...job(),status:"PAUSED"}]);m.deliveries.mockResolvedValue([{id:"unknown"},{id:"orphaned-sending"}]);await changeBroadcastSchedule(actor,id,"resume");expect(m.update.mock.calls[0][0]).toMatchObject({where:{status:"SENDING"},data:{status:"UNKNOWN"}});expect(m.execute.mock.calls[0][0].values).toContain('["unknown","orphaned-sending"]');
});
it("scopes list, cancellation and delivery details to this organization and the author or management",async()=>{
 await listBroadcastSchedules(actor);expect(m.raw.mock.calls[0][0].values).toEqual(expect.arrayContaining(["org","operator",false]));
 m.raw.mockResolvedValueOnce([]);await expect(changeBroadcastSchedule(actor,id,"cancel")).rejects.toMatchObject({status:404});expect(m.update).not.toHaveBeenCalled();
 m.raw.mockResolvedValueOnce([]);await expect(broadcastScheduleDetails(actor,id)).rejects.toMatchObject({status:404});expect(m.deliveries).not.toHaveBeenCalled();
});

it("identifies the exact unavailable selection without looking outside the current account", async () => {
 const rows=input.recipients.slice(0,2);m.tickets.mockResolvedValueOnce([{id:rows[0].ticketId,clientId:rows[0].clientId,senderEmail:"wa-contact:5511",senderName:"Contato",subject:"Contato",mergedIntoId:null,isSpam:false,status:"RESOLVED",client:{name:"Cliente A",active:true}}]);
 await expect(scheduleBroadcast(actor,{...input,recipients:rows})).rejects.toMatchObject({status:409,recipientIssues:[{code:"UNAVAILABLE",recipients:[rows[1]]}]});
 expect(m.tickets).toHaveBeenCalledTimes(1);expect(m.tickets.mock.calls[0][0].where).toMatchObject({organizationId:"org",recipientEmail:"account",source:"WHATSAPP_API"});expect(m.create).not.toHaveBeenCalled();
 expect(m.execute.mock.calls.some(call=>call[0].sql?.includes("INSERT INTO"))).toBe(false);
});
it.each([
 [{mergedIntoId:"canonical"},"MERGED"],
 [{isSpam:true},"SPAM"],
 [{clientId:"another-client"},"CLIENT_CHANGED"],
 [{clientId:null,client:null},"CLIENT_UNLINKED"],
 [{client:{name:"Cliente A",active:false}},"CLIENT_INACTIVE"],
 [{senderEmail:"wa-contact:"},"INVALID_ADDRESS"],
])("explains a disqualifying recipient state without persisting the schedule (%s)",async(overrides,code)=>{
 const row=input.recipients[0];m.tickets.mockResolvedValueOnce([{id:row.ticketId,clientId:row.clientId,senderEmail:"wa-contact:5511",senderName:"Destino A",subject:"Destino A",mergedIntoId:null,isSpam:false,status:"RESOLVED",client:{name:"Cliente A",active:true},...overrides}]);
 await expect(scheduleBroadcast(actor,{...input,recipients:[row]})).rejects.toMatchObject({recipientIssues:[{code,recipients:[expect.objectContaining(row)]}]});expect(m.create).not.toHaveBeenCalled();
});
it("reports the clients sharing the same physical destination even when addresses use different formatting",async()=>{
 const rows=input.recipients.slice(0,2);m.tickets.mockResolvedValueOnce(rows.map((row,i)=>({id:row.ticketId,clientId:row.clientId,senderEmail:i?"wa-contact:5561999999999@s.whatsapp.net":"wa-contact:+55 (61) 99999-9999",senderName:"Destino "+i,subject:"Contato",mergedIntoId:null,isSpam:false,status:"RESOLVED",client:{name:"Cliente "+i,active:true}})));
 await expect(scheduleBroadcast(actor,{...input,recipients:rows})).rejects.toMatchObject({recipientIssues:[{code:"DUPLICATE_DESTINATION",recipients:rows.map(row=>expect.objectContaining(row))}]});expect(m.create).not.toHaveBeenCalled();
});

it("freezes the same image for all scheduled recipients, including image-only broadcasts",async()=>{
 const attachment={uploadId:"image",path:"org/t/image.png",name:"imagem.png",mimeType:"image/png",size:100};m.media.mockResolvedValue(attachment);
 await scheduleBroadcast(actor,{...input,content:"",uploadId:"image"});
 expect(m.create.mock.calls[0][0].data).toHaveLength(75);
 for(const delivery of m.create.mock.calls[0][0].data)expect(delivery).toMatchObject({body:"",attachment});
});
