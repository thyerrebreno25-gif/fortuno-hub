import {beforeEach,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),account:vi.fn(),resolve:vi.fn(),ticket:vi.fn(),history:vi.fn(),count:vi.fn(),create:vi.fn(),claim:vi.fn(),saved:vi.fn(),message:vi.fn(),updateTicket:vi.fn(),bucket:vi.fn(),signed:vi.fn(),download:vi.fn(),provider:vi.fn()}));
vi.mock('@/modules/atendimento/auth',()=>({getServiceCenterMember:m.member,getWhatsAppPermission:m.permission}));
vi.mock('@/modules/whatsapp/account-scope',()=>({currentWhatsAppAccount:m.account}));
vi.mock('@/modules/whatsapp/server',()=>({resolveWhatsappTicketId:m.resolve}));
vi.mock('@/modules/whatsapp/uazapi-server',()=>({sendUazapiMedia:m.provider,sendUazapiText:m.provider}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({storage:{getBucket:m.bucket,from:()=>({createSignedUploadUrl:m.signed,download:m.download})}})}));
vi.mock('@/lib/prisma',()=>{const db={serviceTicket:{findFirst:m.ticket,update:m.updateTicket},serviceTicketHistory:{findFirst:m.history,count:m.count,create:m.create,updateMany:m.claim,update:m.saved},serviceMessage:{create:m.message}};return {prisma:{...db,$transaction:(run:(tx:typeof db)=>unknown)=>run(db)}};});
import {POST} from './route';
const recipient='wa-account:conn:5511',bytes=new Uint8Array([137,80,78,71,13,10,26,10]);
const meta={state:'READY',path:'org/ticket/comments/upload/print.png',name:'print.png',size:bytes.length,mimeType:'image/png',accountRecipient:recipient};
const request=(body:unknown)=>POST(new Request('https://hub/api/whatsapp/ticket/comments/media',{method:'POST',body:JSON.stringify(body)}),{params:Promise.resolve({id:'ticket'})});
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({organizationId:'org',userId:'me',role:'OPERATOR',user:{name:'Ana',email:'ana@example.com'}});m.permission.mockResolvedValue({canEdit:true});m.resolve.mockResolvedValue('ticket');m.account.mockResolvedValue({connection:{phone:'5511'},recipient,where:{organizationId:'org',source:'WHATSAPP_API',recipientEmail:recipient}});m.ticket.mockResolvedValue({id:'ticket',recipientEmail:recipient,assignedToId:'someone-else',status:'RESOLVED'});m.count.mockResolvedValue(0);m.bucket.mockResolvedValue({data:{public:false}});m.signed.mockResolvedValue({data:{token:'scoped-upload'}});m.create.mockResolvedValue({id:'draft'});m.history.mockResolvedValue({id:'draft',createdAt:new Date(),metadata:{...meta}});m.download.mockResolvedValue({data:new Blob([bytes],{type:'image/png'})});m.claim.mockResolvedValue({count:1});m.message.mockResolvedValue({id:'internal-comment'});});
it('prepares a private image for an internal comment without owning or reopening a resolved ticket',async()=>{
 const response=await request({action:'prepare',name:'print.png',size:bytes.length});expect(response.status).toBe(200);expect(await response.json()).toMatchObject({uploadId:'draft',bucket:'whatsapp-attachments',mimeType:'image/png',token:'scoped-upload'});
 expect(m.create.mock.calls[0][0].data).toMatchObject({ticketId:'ticket',userId:'me',type:'WHATSAPP_COMMENT_UPLOAD',metadata:{state:'READY',accountRecipient:recipient}});expect(m.create.mock.calls[0][0].data.metadata.path).toMatch(/^org\/ticket\/comments\//);expect(m.updateTicket).not.toHaveBeenCalled();expect(m.provider).not.toHaveBeenCalled();
});
it('saves image plus optional comment internally, preserving queue, first response and customer-message metrics',async()=>{
 expect((await request({action:'send',uploadId:'draft',caption:'Conferir este valor'})).status).toBe(200);
 expect(m.message.mock.calls[0][0].data).toMatchObject({ticketId:'ticket',direction:'INTERNAL',toEmails:[],textBody:'Conferir este valor',providerMetadata:{type:'WHATSAPP_COMMENT',accountPhone:'5511',userId:'me'},attachments:{create:{name:'print.png',mimeType:'image/png',storagePath:meta.path,size:bytes.length}}});
 expect(Object.keys(m.updateTicket.mock.calls[0][0].data)).toEqual(['updatedAt']);expect(m.saved.mock.calls[0][0].data.metadata).toMatchObject({state:'SAVED',messageId:'internal-comment'});expect(m.provider).not.toHaveBeenCalled();
});
it('supports an image without text and never forwards reply, mention or document flags to a provider',async()=>{expect((await request({action:'send',uploadId:'draft',replyToMessageId:'external',asDocument:true,mentionTargets:[{phone:'55112223333',name:'Team'}]})).status).toBe(200);expect(m.message.mock.calls[0][0].data.textBody).toBeNull();expect(m.provider).not.toHaveBeenCalled();});
it('does not duplicate a previously saved upload, including concurrent claims',async()=>{
 m.history.mockResolvedValueOnce({id:'draft',createdAt:new Date(),metadata:{...meta,state:'SAVED',messageId:'existing'}});expect(await (await request({action:'send',uploadId:'draft'})).json()).toMatchObject({alreadySaved:true,messageId:'existing'});expect(m.download).not.toHaveBeenCalled();
 m.claim.mockResolvedValueOnce({count:0});m.history.mockResolvedValueOnce({id:'draft',createdAt:new Date(),metadata:meta}).mockResolvedValueOnce({metadata:{...meta,state:'SAVED',messageId:'concurrent'}});expect(await (await request({action:'send',uploadId:'draft'})).json()).toMatchObject({alreadySaved:true,messageId:'concurrent'});expect(m.message).not.toHaveBeenCalled();
});
it('rejects non-images, corrupt content and excessive files before saving',async()=>{
 for(const name of ['arquivo.pdf','arquivo.svg','arquivo.xls'])expect((await request({action:'prepare',name,size:8})).status).toBe(400);
 expect((await request({action:'prepare',name:'print.png',size:26*1024*1024})).status).toBe(400);
 m.download.mockResolvedValueOnce({data:new Blob(['MZbadimg'])});expect((await request({action:'send',uploadId:'draft'})).status).toBe(400);expect(m.claim).not.toHaveBeenCalled();expect(m.message).not.toHaveBeenCalled();
});
it('enforces member permissions, account, organization and author scope',async()=>{
 m.member.mockResolvedValueOnce(null);expect((await request({action:'prepare',name:'print.png',size:8})).status).toBe(401);
 m.permission.mockResolvedValueOnce({canEdit:false});expect((await request({action:'prepare',name:'print.png',size:8})).status).toBe(403);
 m.ticket.mockResolvedValueOnce(null);expect((await request({action:'send',uploadId:'draft'})).status).toBe(404);
 m.history.mockResolvedValueOnce({id:'draft',createdAt:new Date(),metadata:{...meta,accountRecipient:'other'}});expect((await request({action:'send',uploadId:'draft'})).status).toBe(404);
 m.history.mockResolvedValueOnce({id:'draft',createdAt:new Date(),metadata:{...meta,path:'other/ticket/comments/file'}});expect((await request({action:'send',uploadId:'draft'})).status).toBe(400);
 expect(m.history.mock.calls[0][0].where).toMatchObject({ticketId:'ticket',userId:'me',type:'WHATSAPP_COMMENT_UPLOAD'});expect(m.ticket.mock.calls[0][0].where).toMatchObject({organizationId:'org',recipientEmail:recipient});expect(m.message).not.toHaveBeenCalled();
});
it('rejects expired uploads, public buckets and account changes before persisting a comment',async()=>{
 m.history.mockResolvedValueOnce({id:'draft',createdAt:new Date(Date.now()-3600001),metadata:meta});expect((await request({action:'send',uploadId:'draft'})).status).toBe(410);
 m.bucket.mockResolvedValueOnce({data:{public:true}});expect((await request({action:'prepare',name:'print.png',size:8})).status).toBe(503);
 const account=await m.account();m.account.mockResolvedValueOnce(account).mockResolvedValueOnce({...account,recipient:'changed'});expect((await request({action:'send',uploadId:'draft'})).status).toBe(409);expect(m.message).not.toHaveBeenCalled();expect(m.provider).not.toHaveBeenCalled();
});
