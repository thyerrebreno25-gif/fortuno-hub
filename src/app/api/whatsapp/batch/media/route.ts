import {NextResponse} from "next/server";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {createAdminClient} from "@/lib/supabase/admin";
import {getServiceCenterMember,getWhatsAppPermission} from "@/modules/atendimento/auth";
import {currentWhatsAppAccount} from "@/modules/whatsapp/account-scope";
import {broadcastImageInfo,BroadcastMediaError} from "@/modules/whatsapp/broadcast-media";
import {WHATSAPP_FILES_BUCKET,WHATSAPP_FILE_LIMIT,WhatsAppFileError} from "@/modules/whatsapp/outbound-files";
const inputSchema=z.object({ticketId:z.string().min(1).max(100),name:z.string().min(1).max(200),size:z.number().int().positive().max(5*1024*1024)});
export async function POST(request:Request){
 try{
  const member=await getServiceCenterMember();if(!member||member.role==="CLIENT")return NextResponse.json({error:"Sem permissão de envio."},{status:403});
  const permission=await getWhatsAppPermission(member.organizationId,member.role);if(!permission.canView||!permission.canEdit)return NextResponse.json({error:"Sem permissão de envio."},{status:403});
  const input=inputSchema.parse(await request.json()),info=broadcastImageInfo(input.name,input.size),account=await currentWhatsAppAccount(member.organizationId);
  if(!account.recipient)return NextResponse.json({error:"Conecte o WhatsApp antes de anexar."},{status:409});
  const ticket=await prisma.serviceTicket.findFirst({where:{...account.where,id:input.ticketId,mergedIntoId:null,isSpam:false,status:{not:"SPAM"},client:{active:true}},select:{id:true}});
  if(!ticket)return NextResponse.json({error:"Selecione um destinatário disponível antes de anexar a imagem."},{status:409});
  const recent=await prisma.serviceTicketHistory.count({where:{userId:member.userId,type:"WHATSAPP_BROADCAST_UPLOAD",createdAt:{gte:new Date(Date.now()-3600000)},ticket:{organizationId:member.organizationId}}});
  if(recent>=100)return NextResponse.json({error:"Limite de preparação de imagens atingido. Tente mais tarde."},{status:429});
  const admin=createAdminClient();if(!admin)throw new BroadcastMediaError("Armazenamento de imagens indisponível.",503);
  const bucket=await admin.storage.getBucket(WHATSAPP_FILES_BUCKET);
  if(!bucket.data){if(bucket.error&&!/not found|does not exist|404/i.test(bucket.error.message))throw new BroadcastMediaError("Armazenamento privado indisponível.",503);const created=await admin.storage.createBucket(WHATSAPP_FILES_BUCKET,{public:false,fileSizeLimit:WHATSAPP_FILE_LIMIT});if(created.error&&!/already exists|duplicate/i.test(created.error.message))throw new BroadcastMediaError("Não foi possível preparar o armazenamento.",503);}
  else if(bucket.data.public)throw new BroadcastMediaError("O armazenamento de imagens precisa ser privado.",503);
  const path=member.organizationId+"/"+ticket.id+"/broadcast/"+crypto.randomUUID()+"/"+info.name.replace(/[^a-zA-Z0-9._-]/g,"_");
  const upload=await admin.storage.from(WHATSAPP_FILES_BUCKET).createSignedUploadUrl(path);
  if(upload.error||!upload.data)throw new BroadcastMediaError("Não foi possível preparar a imagem.",503);
  const draft=await prisma.serviceTicketHistory.create({data:{ticketId:ticket.id,userId:member.userId,type:"WHATSAPP_BROADCAST_UPLOAD",message:"Imagem preparada para transmissão.",metadata:{path,name:info.name,size:input.size,mimeType:info.mimeType,accountRecipient:account.recipient}}});
  return NextResponse.json({uploadId:draft.id,path,token:upload.data.token,bucket:WHATSAPP_FILES_BUCKET,mimeType:info.mimeType},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return NextResponse.json({error:error instanceof BroadcastMediaError||error instanceof WhatsAppFileError?error.message:error instanceof z.ZodError?"Selecione uma imagem de até 5 MB.":"Não foi possível preparar a imagem."},{status:error instanceof BroadcastMediaError?error.status:error instanceof z.ZodError||error instanceof WhatsAppFileError?400:500});}
}
