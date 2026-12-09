import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {createAdminClient} from '@/lib/supabase/admin';
import {getServiceCenterMember,getWhatsAppPermission} from '@/modules/atendimento/auth';
import {currentWhatsAppAccount} from '@/modules/whatsapp/account-scope';
import {resolveWhatsappTicketId} from '@/modules/whatsapp/server';
import {WhatsAppFileError,WHATSAPP_FILES_BUCKET,WHATSAPP_FILE_LIMIT} from '@/modules/whatsapp/outbound-files';
import {checkedCommentImage,whatsappCommentImageInfo} from '@/modules/whatsapp/comment-images';
import type {Prisma} from '@/generated/prisma/client';
export const runtime='nodejs';
export const maxDuration=60;
class CommentImageError extends Error{constructor(message:string,public status=400){super(message);}}
const inputSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('prepare'),name:z.string().min(1).max(200),size:z.number().int().positive().max(WHATSAPP_FILE_LIMIT)}),
 z.object({action:z.literal('send'),uploadId:z.string().min(1).max(100),caption:z.string().trim().max(5000).default('')}),
]);
const metadataSchema=z.object({state:z.enum(['READY','SAVING','SAVED']),path:z.string(),name:z.string(),size:z.number().int().positive().max(WHATSAPP_FILE_LIMIT),mimeType:z.string(),accountRecipient:z.string(),messageId:z.string().optional()});
async function commentTicket(organizationId:string,id:string,db:Pick<Prisma.TransactionClient,'serviceTicket'|'whatsAppConnection'>=prisma){
 const account=await currentWhatsAppAccount(organizationId,db);
 const ticket=await db.serviceTicket.findFirst({where:{id,...account.where,mergedIntoId:null,isSpam:false},select:{id:true,recipientEmail:true}});
 if(!ticket||!account.recipient||!account.connection?.phone)throw new CommentImageError('Conversa indisponível nesta conta.',404);
 return {ticket,account};
}
export async function POST(request:Request,context:{params:Promise<{id:string}>}){try{
 const member=await getServiceCenterMember();if(!member)throw new CommentImageError('Sessão inválida.',401);
 const permission=await getWhatsAppPermission(member.organizationId,member.role);if(!permission.canEdit||member.role==='CLIENT')throw new CommentImageError('Sem permissão para comentar.',403);
 const input=inputSchema.parse(await request.json()),id=await resolveWhatsappTicketId((await context.params).id,member.organizationId);
 const {ticket,account}=await commentTicket(member.organizationId,id),admin=createAdminClient();if(!admin)throw new CommentImageError('Armazenamento de imagens indisponível.',503);
 const storage=admin.storage.from(WHATSAPP_FILES_BUCKET);
 if(input.action==='prepare'){
  const info=whatsappCommentImageInfo(input.name,input.size);
  if(await prisma.serviceTicketHistory.count({where:{userId:member.userId,type:'WHATSAPP_COMMENT_UPLOAD',createdAt:{gte:new Date(Date.now()-3600000)},ticket:{organizationId:member.organizationId}}})>=100)throw new CommentImageError('Limite de preparação de imagens atingido. Tente mais tarde.',429);
  const {data:bucket,error:bucketError}=await admin.storage.getBucket(WHATSAPP_FILES_BUCKET);
  if(!bucket){if(bucketError&&!/not found|does not exist|404/i.test(bucketError.message))throw new CommentImageError('Não foi possível consultar o armazenamento privado.',503);const {error}=await admin.storage.createBucket(WHATSAPP_FILES_BUCKET,{public:false,fileSizeLimit:WHATSAPP_FILE_LIMIT});if(error&&!/already exists|duplicate/i.test(error.message))throw new CommentImageError('Não foi possível preparar o armazenamento privado.',503);}else if(bucket.public)throw new CommentImageError('O armazenamento de comentários precisa ser privado.',503);
  const path=`${member.organizationId}/${ticket.id}/comments/${crypto.randomUUID()}/${info.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
  const {data:upload,error}=await storage.createSignedUploadUrl(path);if(error||!upload)throw new CommentImageError('Não foi possível preparar a imagem.',503);
  const draft=await prisma.serviceTicketHistory.create({data:{ticketId:ticket.id,userId:member.userId,type:'WHATSAPP_COMMENT_UPLOAD',message:'Imagem preparada para comentário interno.',metadata:{state:'READY',path,name:info.name,size:input.size,mimeType:info.mimeType,accountRecipient:account.recipient}}});
  return NextResponse.json({uploadId:draft.id,path,token:upload.token,bucket:WHATSAPP_FILES_BUCKET,mimeType:info.mimeType});
 }
 const where={id:input.uploadId,ticketId:ticket.id,userId:member.userId,type:'WHATSAPP_COMMENT_UPLOAD'};
 const draft=await prisma.serviceTicketHistory.findFirst({where}),parsed=metadataSchema.safeParse(draft?.metadata);
 if(!draft||!parsed.success||parsed.data.accountRecipient!==account.recipient)throw new CommentImageError('Imagem não encontrada nesta conta e conversa.',404);
 const meta=parsed.data;if(meta.state==='SAVED')return NextResponse.json({ok:true,messageId:meta.messageId,alreadySaved:true});
 if(meta.state!=='READY')throw new CommentImageError('Comentário em processamento. Confira a conversa antes de repetir.',409);
 if(Date.now()-draft.createdAt.getTime()>3600000)throw new CommentImageError('A preparação expirou. Anexe a imagem novamente.',410);
 if(!meta.path.startsWith(`${member.organizationId}/${ticket.id}/comments/`))throw new CommentImageError('Imagem inválida.',400);
 const file=await storage.download(meta.path);if(file.error||!file.data||file.data.size!==meta.size||file.data.size>WHATSAPP_FILE_LIMIT)throw new CommentImageError('O upload da imagem está incompleto. Tente novamente.');
 const info=checkedCommentImage(meta.name,new Uint8Array(await file.data.arrayBuffer()));
 // This transaction only writes INTERNAL records. It never calls a WhatsApp provider.
 const result=await prisma.$transaction(async tx=>{
  const current=await commentTicket(member.organizationId,ticket.id,tx);if(current.account.recipient!==meta.accountRecipient)throw new CommentImageError('A conta da conversa mudou. Anexe a imagem novamente.',409);
  const claimed=await tx.serviceTicketHistory.updateMany({where:{...where,metadata:{path:['state'],equals:'READY'}},data:{metadata:{...meta,state:'SAVING'}}});
  if(!claimed.count){const saved=metadataSchema.safeParse((await tx.serviceTicketHistory.findFirst({where}))?.metadata);if(saved.success&&saved.data.state==='SAVED')return {messageId:saved.data.messageId,alreadySaved:true};throw new CommentImageError('Comentário em processamento. Confira a conversa antes de repetir.',409);}
  const now=new Date();
  const message=await tx.serviceMessage.create({data:{ticketId:ticket.id,direction:'INTERNAL',fromName:member.user.name||member.user.email,fromEmail:member.user.email,toEmails:[],textBody:input.caption||null,receivedAt:now,providerMetadata:{type:'WHATSAPP_COMMENT',accountPhone:current.account.connection!.phone,userId:member.userId,uploadId:draft.id},attachments:{create:{name:info.name,mimeType:info.mimeType,size:meta.size,storagePath:meta.path}}}});
  await tx.serviceTicket.update({where:{id:ticket.id,mergedIntoId:null},data:{updatedAt:now}});
  await tx.serviceTicketHistory.update({where:{id:draft.id},data:{metadata:{...meta,state:'SAVED',messageId:message.id},message:'Imagem salva no comentário interno.'}});
  await tx.serviceTicketHistory.create({data:{ticketId:ticket.id,userId:member.userId,type:'WHATSAPP_COMMENTED',message:'Comentário interno com imagem adicionado à conversa.'}});
  return {messageId:message.id};
 },{maxWait:10000,timeout:30000});
 return NextResponse.json({ok:true,...result});
}catch(error){return NextResponse.json({error:error instanceof z.ZodError?'Confira os dados da imagem.':error instanceof CommentImageError||error instanceof WhatsAppFileError?error.message:'Não foi possível salvar a imagem no comentário.'},{status:error instanceof CommentImageError?error.status:error instanceof WhatsAppFileError||error instanceof z.ZodError?400:500});}}
