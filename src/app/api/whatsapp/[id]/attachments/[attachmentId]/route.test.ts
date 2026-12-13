import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/modules/whatsapp/media-archive",()=>({WHATSAPP_ARCHIVE_BUCKET:"whatsapp-archive",prioritizeWhatsAppArchive:async()=>{}}));
vi.mock("@/modules/whatsapp/server", () => ({ resolveWhatsappTicketId: async (id: string) => id }));
const m = vi.hoisted(() => ({ member: vi.fn(), permission: vi.fn(), find: vi.fn(), download: vi.fn(), stored: vi.fn(),upload:vi.fn(),archive:vi.fn(),signed:vi.fn(),connection:vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { whatsAppConnection: { findUnique: m.connection }, serviceAttachment: { findFirst: m.find,updateMany:m.archive } } }));
vi.mock("@/modules/atendimento/auth", () => ({ getServiceCenterMember: m.member, getWhatsAppPermission: m.permission }));
vi.mock("@/modules/whatsapp/uazapi-server", () => ({ downloadUazapiMedia: m.download,WhatsAppMediaUnavailableError:class extends Error{readonly code="WHATSAPP_MEDIA_UNAVAILABLE";constructor(){super("Arquivo indisponível na API do WhatsApp.");}} }));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:()=>({storage:{from:()=>({download:m.stored,upload:m.upload,createSignedUrl:m.signed})}})}));
import { GET } from "./route";
import {WhatsAppMediaUnavailableError} from "@/modules/whatsapp/uazapi-server";
const context = { params: Promise.resolve({ id: "ticket", attachmentId: "attachment" }) };
beforeEach(() => { vi.clearAllMocks(); m.connection.mockResolvedValue({id:"conn",organizationId:"org",phone:"5511888888888",instanceId:"instance",status:"CONNECTED",expiresAt:null}); m.member.mockResolvedValue({ organizationId: "org", role: "MASTER" }); m.permission.mockResolvedValue({ canView: true }); m.upload.mockResolvedValue({error:null});m.archive.mockResolvedValue({count:1}); m.find.mockResolvedValue({ name: "AudioMessage", mimeType: null, externalAttachmentId: "uazapi:i:msg" }); m.download.mockResolvedValue({ body: new TextEncoder().encode("OggS123456"), mimeType: "", size: 10 }); });
describe("Authorized WhatsApp media previews", () => {
  it("serves inline audio with the correct MIME and partial content for seeking", async () => {
    const response = await GET(new Request("https://hub/file?preview=1", { headers: { Range: "bytes=4-7" } }), context);
    expect(response.status).toBe(206); expect(response.headers.get("content-type")).toBe("audio/ogg"); expect(response.headers.get("content-range")).toBe("bytes 4-7/10"); expect(response.headers.get("content-disposition")).toContain("inline"); expect(await response.text()).toBe("1234");
  });
  it("keeps ordinary downloads as attachments", async () => { const response = await GET(new Request("https://hub/file"), context); expect(response.status).toBe(200); expect(response.headers.get("content-disposition")).toContain("attachment"); });
  it("does not allow HTML previews", async () => { m.download.mockResolvedValue({ body: new TextEncoder().encode("<html>"), mimeType: "text/html" }); expect((await GET(new Request("https://hub/file?preview=1"), context)).status).toBe(415); });
  it("rejects unsatisfiable ranges", async () => { const response = await GET(new Request("https://hub/file?preview=1", { headers: { Range: "bytes=50-" } }), context); expect(response.status).toBe(416); expect(response.headers.get("content-range")).toBe("bytes */10"); });
  it("requires authentication and view permission before accessing media", async () => {
    m.member.mockResolvedValueOnce(null); expect((await GET(new Request("https://hub/file?preview=1"), context)).status).toBe(401);
    m.permission.mockResolvedValueOnce({ canView: false }); expect((await GET(new Request("https://hub/file?preview=1"), context)).status).toBe(403); expect(m.download).not.toHaveBeenCalled();
  });
  it("scopes the attachment lookup to the user's organization and ticket", async () => {
    m.find.mockResolvedValueOnce(null); expect((await GET(new Request("https://hub/file?preview=1"), context)).status).toBe(404);
    expect(m.find.mock.calls[0][0].where.message).toMatchObject({ ticketId: "ticket", ticket: { organizationId: "org", source: "WHATSAPP_API" } }); expect(m.download).not.toHaveBeenCalled();
  });
});

it("downloads sent private attachments through the same authenticated route",async()=>{
 m.find.mockResolvedValueOnce({name:"arquivo.pdf",mimeType:"application/pdf",externalAttachmentId:null,storagePath:"org/ticket/upload/file.pdf"});m.stored.mockResolvedValueOnce({data:new Blob(["%PDF-1.7"])});
 const response=await GET(new Request("https://hub/file"),context);expect(response.status).toBe(200);expect(await response.text()).toBe("%PDF-1.7");expect(m.download).not.toHaveBeenCalled();
});
it('opens an internal-comment image privately without consulting the WhatsApp provider',async()=>{
 const bytes=new Uint8Array([137,80,78,71,13,10,26,10]);
 m.find.mockResolvedValueOnce({name:'print.png',mimeType:'image/png',externalAttachmentId:null,storagePath:'org/ticket/comments/upload/print.png',message:{providerMetadata:{type:'WHATSAPP_COMMENT',accountPhone:'5511888888888'}}});m.stored.mockResolvedValueOnce({data:new Blob([bytes])});
 const response=await GET(new Request('https://hub/file?preview=1'),context);expect(response.status).toBe(200);expect(response.headers.get('content-type')).toBe('image/png');expect(response.headers.get('cache-control')).toContain('private');expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);expect(m.download).not.toHaveBeenCalled();
});
it("rejects a private storage path outside the authenticated organization",async()=>{
 m.find.mockResolvedValueOnce({name:"arquivo.pdf",mimeType:"application/pdf",externalAttachmentId:null,storagePath:"other/ticket/file.pdf"});
 expect((await GET(new Request("https://hub/file"),context)).status).toBe(502);expect(m.stored).not.toHaveBeenCalled();
});

it('returns an actionable media error and passes only the scoped original reference to recovery',async()=>{m.find.mockResolvedValueOnce({name:'ImageMessage',externalAttachmentId:'uazapi:instance:old',message:{providerMetadata:{chatId:'123@g.us',messageId:'original',privateField:'hidden'}}});m.download.mockRejectedValueOnce(new WhatsAppMediaUnavailableError());const response=await GET(new Request('https://hub/file?preview=1'),context);expect(response.status).toBe(404);expect(await response.json()).toEqual({error:'Arquivo indisponível na API do WhatsApp.',code:'WHATSAPP_MEDIA_UNAVAILABLE'});expect(m.download).toHaveBeenCalledWith('org','uazapi:instance:old',{chatId:'123@g.us',messageId:'original'});expect(response.headers.get('cache-control')).toContain('no-store');});

it('archives a recovered image privately and scopes the saved reference to the same account and attachment',async()=>{m.download.mockResolvedValueOnce({body:new Uint8Array([255,216,255,0]),mimeType:'image/jpeg',size:4});const response=await GET(new Request('https://hub/file?preview=1'),context);expect(response.status).toBe(200);expect(m.upload.mock.calls[0][0]).toMatch(/^org\/whatsapp-received\/[a-f0-9]{64}\/original$/);expect(m.archive.mock.calls[0][0]).toMatchObject({where:{id:'attachment',storagePath:null,externalAttachmentId:'uazapi:i:msg',message:{ticketId:'ticket',ticket:{organizationId:'org',recipientEmail:'wa-account:conn:5511888888888'}}},data:{mimeType:'image/jpeg',size:4}});});
it('still opens an available image if private archiving is unavailable',async()=>{m.download.mockResolvedValueOnce({body:new Uint8Array([255,216,255,0]),mimeType:'image/jpeg',size:4});m.upload.mockResolvedValueOnce({error:{message:'unavailable'}});const response=await GET(new Request('https://hub/file?preview=1'),context);expect(response.status).toBe(200);expect(m.archive).not.toHaveBeenCalled();});

it("opens a preserved PDF while the original provider is disconnected, without reading the provider or buffering the object",async()=>{
 m.connection.mockResolvedValueOnce({id:"conn",organizationId:"org",phone:"5511888888888",status:"DISCONNECTED",expiresAt:new Date(0)});
 m.find.mockResolvedValueOnce({name:"comprovante.pdf",mimeType:"application/pdf",storagePath:"org/whatsapp-archive/hash/original",externalAttachmentId:"uazapi:old:msg"});
 m.signed.mockResolvedValueOnce({data:{signedUrl:"https://storage.example/private-signed"},error:null});
 const response=await GET(new Request("https://hub/file"),context);expect(response.status).toBe(307);expect(response.headers.get("location")).toBe("https://storage.example/private-signed");expect(response.headers.get("cache-control")).toBe("private, no-store");expect(m.signed).toHaveBeenCalledWith("org/whatsapp-archive/hash/original",120,{download:"comprovante.pdf"});expect(m.download).not.toHaveBeenCalled();expect(m.stored).not.toHaveBeenCalled();
});
