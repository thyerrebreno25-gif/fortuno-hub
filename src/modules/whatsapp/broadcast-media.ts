export {broadcastImageInfo} from "./broadcast-image-policy";
import "server-only";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {createAdminClient} from "@/lib/supabase/admin";
import {WHATSAPP_FILES_BUCKET,validFileContent} from "./outbound-files";
export const broadcastAttachmentSchema=z.object({uploadId:z.string().min(1),path:z.string().min(1),name:z.string().min(1),mimeType:z.enum(["image/jpeg","image/png","image/webp","image/gif"]),size:z.number().int().positive().max(5*1024*1024)});
export type BroadcastAttachment=z.infer<typeof broadcastAttachmentSchema>;
export class BroadcastMediaError extends Error{constructor(message:string,public status=400){super(message);}}
export async function resolveBroadcastAttachment(uploadId:string|undefined,actor:{organizationId:string;userId:string},accountRecipient:string){
 if(!uploadId)return undefined;
 const draft=await prisma.serviceTicketHistory.findFirst({where:{id:uploadId,userId:actor.userId,type:"WHATSAPP_BROADCAST_UPLOAD",ticket:{organizationId:actor.organizationId}}});
 const parsed=broadcastAttachmentSchema.extend({accountRecipient:z.string()}).safeParse({...((draft?.metadata&&typeof draft.metadata==="object")?draft.metadata:{}),uploadId});
 if(!draft||!parsed.success||parsed.data.accountRecipient!==accountRecipient||!parsed.data.path.startsWith(actor.organizationId+"/")||Date.now()-draft.createdAt.getTime()>3600000)throw new BroadcastMediaError("A imagem não está disponível nesta conta ou a preparação expirou. Selecione-a novamente.");
 const {accountRecipient:_,...attachment}=parsed.data;void _;
 const stored=await createAdminClient()?.storage.from(WHATSAPP_FILES_BUCKET).download(attachment.path);
 if(!stored?.data||stored.error||stored.data.size!==attachment.size||!validFileContent(attachment.name,new Uint8Array(await stored.data.arrayBuffer())))throw new BroadcastMediaError("O upload da imagem está incompleto ou o conteúdo é inválido. Selecione-a novamente.");
 return attachment;
}
export async function broadcastImageUrl(value:unknown,organizationId:string){
 const parsed=broadcastAttachmentSchema.safeParse(value);
 if(!parsed.success||!parsed.data.path.startsWith(organizationId+"/"))throw new BroadcastMediaError("A imagem salva para esta transmissão é inválida.",409);
 const signed=await createAdminClient()?.storage.from(WHATSAPP_FILES_BUCKET).createSignedUrl(parsed.data.path,300);
 if(!signed?.data||signed.error)throw new BroadcastMediaError("Não foi possível abrir a imagem salva. O destinatário continua pendente.",503);
 return {attachment:parsed.data,url:signed.data.signedUrl};
}
