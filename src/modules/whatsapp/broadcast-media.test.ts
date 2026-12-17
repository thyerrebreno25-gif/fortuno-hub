import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({draft:vi.fn(),download:vi.fn(),signed:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{serviceTicketHistory:{findFirst:m.draft}}}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:()=>({storage:{from:()=>({download:m.download,createSignedUrl:m.signed})}})}));
import {resolveBroadcastAttachment,broadcastImageUrl} from "./broadcast-media";
import {broadcastImageInfo} from "./broadcast-image-policy";
const attachment={uploadId:"upload",path:"org/t/file.png",name:"file.png",size:8,mimeType:"image/png"};
const actor={organizationId:"org",userId:"me"};
beforeEach(()=>{vi.resetAllMocks();m.draft.mockResolvedValue({createdAt:new Date(),metadata:{...attachment,accountRecipient:"account"}});m.download.mockResolvedValue({data:new Blob([new Uint8Array([137,80,78,71,13,10,26,10])])});m.signed.mockResolvedValue({data:{signedUrl:"https://storage.test/signed"}});});
it("validates images without allowing unsupported documents or oversized broadcasts",()=>{
 expect(broadcastImageInfo("foto.jpg",500).type).toBe("image");
 for(const [name,size] of [["file.pdf",100],["file.png",5*1024*1024+1],["../file.png",100]] as const)expect(()=>broadcastImageInfo(name,size)).toThrow();
});
it("checks owner, organization, physical account and the uploaded bytes before freezing",async()=>{
 expect(await resolveBroadcastAttachment("upload",actor,"account")).toEqual(attachment);
 expect(m.draft).toHaveBeenCalledWith({where:{id:"upload",userId:"me",type:"WHATSAPP_BROADCAST_UPLOAD",ticket:{organizationId:"org"}}});
 await expect(resolveBroadcastAttachment("upload",actor,"another")).rejects.toThrow("disponível");
 m.download.mockResolvedValue({data:new Blob(["notimage"])});await expect(resolveBroadcastAttachment("upload",actor,"account")).rejects.toThrow("inválido");
});
it("rejects expired preparations and paths from other organizations",async()=>{
 m.draft.mockResolvedValueOnce({createdAt:new Date(Date.now()-3600001),metadata:{...attachment,accountRecipient:"account"}});
 await expect(resolveBroadcastAttachment("upload",actor,"account")).rejects.toThrow("expirou");
 await expect(broadcastImageUrl({...attachment,path:"other/file.png"},"org")).rejects.toThrow("inválida");expect(m.signed).not.toHaveBeenCalled();
});
it("generates a fresh short-lived provider URL for each delivery, even months after scheduling",async()=>{
 for(let i=0;i<3;i++)expect(await broadcastImageUrl(attachment,"org")).toEqual({attachment,url:"https://storage.test/signed"});
 expect(m.signed).toHaveBeenCalledTimes(3);expect(m.signed).toHaveBeenLastCalledWith(attachment.path,300);
});
