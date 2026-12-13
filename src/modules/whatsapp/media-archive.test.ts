
import {beforeEach,expect,it,vi} from "vitest";
vi.mock("./media-archive-lease",()=>({runMediaArchiveBatch:(work:()=>Promise<void>)=>work()}));
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({query:vi.fn(),execute:vi.fn(),find:vi.fn(),connection:vi.fn(),link:vi.fn(),ticket:vi.fn(),getBucket:vi.fn(),createBucket:vi.fn(),info:vi.fn(),upload:vi.fn(),download:vi.fn()}));
vi.mock("@/lib/prisma",()=>{const tx={$queryRaw:m.query,$executeRaw:m.execute,serviceAttachment:{findFirst:m.find,updateMany:m.link},serviceTicket:{updateMany:m.ticket}};return {prisma:{...tx,whatsAppConnection:{findFirst:m.connection},$transaction:(fn:(tx:unknown)=>unknown)=>fn(tx)}};});
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:()=>({storage:{getBucket:m.getBucket,createBucket:m.createBucket,from:()=>({info:m.info,upload:m.upload})}})}));
vi.mock("./uazapi-server",()=>({downloadUazapiMediaStream:m.download,WhatsAppMediaUnavailableError:class extends Error{}}));
import {processWhatsAppMediaArchives,archiveObjectPath,archiveRetry} from "./media-archive";
import {WhatsAppMediaUnavailableError} from "./uazapi-server";
const job={attachmentId:"a",organizationId:"org",connectionId:"c",accountRecipient:"wa-account:c:5511",attempts:1,leaseId:"lease"};
const file=()=>({body:new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode("%PDF-1.7 original"));c.close();}}),mimeType:"application/pdf",size:17});
beforeEach(()=>{vi.resetAllMocks();m.query.mockResolvedValueOnce([job]).mockResolvedValue([]);m.execute.mockResolvedValue(1);m.find.mockResolvedValue({id:"a",storagePath:null,externalAttachmentId:"uazapi:old:msg",mimeType:"application/pdf",message:{ticketId:"t",providerMetadata:{chatId:"123@g.us",messageId:"msg",apiMessageId:"5511:msg"}}});m.connection.mockResolvedValue({id:"c",phone:"5511",instanceId:"current",status:"CONNECTED",expiresAt:null});m.link.mockResolvedValue({count:1});m.ticket.mockResolvedValue({count:1});m.getBucket.mockResolvedValue({data:{public:false},error:null});m.download.mockImplementation(async()=>file());let storedSize=0;m.info.mockImplementation(async()=>storedSize?{data:{size:storedSize,contentType:"application/pdf"},error:null}:{data:null,error:{message:"not found"}});m.upload.mockImplementation(async(_path:string,body:ReadableStream<Uint8Array>)=>{const reader=body.getReader();for(;;){const part=await reader.read();if(part.done)break;storedSize+=part.value.length;}return {error:null};});});
it("saves an unopened PDF before linking it, with no send, read receipt or ticket status change",async()=>{
 await processWhatsAppMediaArchives(undefined,{maxFiles:1});
 expect(m.download).toHaveBeenCalledWith("org","uazapi:current:5511:msg",{chatId:"123@g.us",messageId:"msg"},expect.any(AbortSignal),{id:"c",phone:"5511"});
 expect(m.upload.mock.calls[0][0]).toBe(archiveObjectPath("org",job.accountRecipient,"a"));
 expect(m.upload.mock.calls[0][2]).toMatchObject({contentType:"application/pdf",upsert:false});
 expect(m.link.mock.calls[0][0].data).toMatchObject({mimeType:"application/pdf",size:17,storagePath:expect.stringContaining("org/whatsapp-archive/")});
 const sql=m.execute.mock.calls.at(-1)![0];expect(sql.strings.join("")).toContain("INTERVAL '6 months'");expect(sql.values.join(" ")).toMatch(/[a-f0-9]{64}/);
 expect(m.ticket.mock.calls[0][0].data).toEqual({updatedAt:expect.any(Date)});
});
it("never claims a file is preserved if the upload or size verification failed",async()=>{
 m.upload.mockResolvedValueOnce({error:{message:"PRIVATE detail"}});await processWhatsAppMediaArchives(undefined,{maxFiles:1});expect(m.link).not.toHaveBeenCalled();expect(m.execute.mock.calls.at(-1)![0].values).toContain("RETRY");expect(JSON.stringify(m.execute.mock.calls)).not.toContain("PRIVATE");
});
it("recovers the confirmed object after an upload succeeded but database persistence failed, without downloading again",async()=>{
 m.info.mockResolvedValueOnce({data:{size:17,contentType:"application/pdf"},error:null});await processWhatsAppMediaArchives(undefined,{maxFiles:1});expect(m.download).not.toHaveBeenCalled();expect(m.upload).not.toHaveBeenCalled();expect(m.link).toHaveBeenCalledOnce();
});
it("does not download files from a replaced phone or upload into public storage",async()=>{
 m.connection.mockResolvedValueOnce({id:"c",phone:"other",instanceId:"current",status:"CONNECTED"});await processWhatsAppMediaArchives(undefined,{maxFiles:1});expect(m.download).not.toHaveBeenCalled();expect(m.link).not.toHaveBeenCalled();
 m.query.mockResolvedValueOnce([job]);m.getBucket.mockResolvedValueOnce({data:{public:true},error:null});await processWhatsAppMediaArchives(undefined,{maxFiles:1});expect(m.download).not.toHaveBeenCalled();
});
it("stops when another worker owns the queue and does not call the provider for an empty queue",async()=>{
 m.query.mockReset().mockResolvedValue([]);await processWhatsAppMediaArchives();expect(m.download).not.toHaveBeenCalled();expect(m.getBucket).not.toHaveBeenCalled();
});
it("keeps all file types and can stream a received file beyond the outgoing 25 MB limit",async()=>{
 const chunk=new Uint8Array(1024*1024).fill(5);m.download.mockImplementationOnce(async()=>({body:new ReadableStream<Uint8Array>({start(c){for(let i=0;i<26;i++)c.enqueue(chunk);c.close();}}),mimeType:"application/vnd.ms-excel",size:26*chunk.length}));
 await processWhatsAppMediaArchives(undefined,{maxFiles:1});expect(m.upload.mock.calls[0][2].contentType).toBe("application/vnd.ms-excel");expect(m.link.mock.calls[0][0].data.size).toBe(26*chunk.length);
});
it("only marks a repeatedly unavailable original after bounded attempts, preserving a visible failure",async()=>{
 m.query.mockReset().mockResolvedValueOnce([{...job,attempts:3}]).mockResolvedValue([]);m.download.mockRejectedValueOnce(new WhatsAppMediaUnavailableError());await processWhatsAppMediaArchives(undefined,{maxFiles:1});expect(m.link).not.toHaveBeenCalled();expect(m.execute.mock.calls.at(-1)![0].values).toContain("UNAVAILABLE");
 expect(archiveRetry(2,true).status).toBe("RETRY");expect(archiveRetry(3,false).status).toBe("RETRY");
});
