import "server-only";
import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
import {normalizeWhatsappIdentity,whatsappChannelAddress} from "./core";
import {object,normalizeUazapiEvent} from "./uazapi";
import {signedWhatsappText} from "./operator-signature";
import type {whatsappConnection} from "./uazapi-server";

type Connection=NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>;
type Message=Extract<NonNullable<ReturnType<typeof normalizeUazapiEvent>>,{kind:"messages"}>;
const milliseconds=(value:number)=>value<1e12?value*1000:value;

/** An edit is a state change of one exact provider ID, never a new send. */
export async function receiveMessageEdit(connection:Connection,event:Message){
 if(!event.edit||!connection.phone)return;
 const accountPhone=connection.phone;
 const senderEmail=whatsappChannelAddress(event.group?"GROUP":"CONTACT",normalizeWhatsappIdentity(event.group?"GROUP":"CONTACT",event.chatId));
 const recipientEmail=`wa-account:${connection.id}:${accountPhone}`;
 const ticketScope={organizationId:connection.organizationId,source:"WHATSAPP_API" as const,senderEmail,recipientEmail};
 const targetId=event.edit.targetId;
 await prisma.$transaction(async tx=>{
  const account=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM "WhatsAppConnection" WHERE id=${connection.id} AND "organizationId"=${connection.organizationId} AND "instanceId"=${connection.instanceId} AND phone=${accountPhone} AND status='CONNECTED' FOR SHARE`;
  if(!account.length)return;
  const candidate=await tx.serviceMessage.findFirst({where:{ticket:ticketScope,direction:event.fromMe?"OUTBOUND":"INBOUND",OR:[
   {externalMessageId:`uazapi:${accountPhone}:${targetId}`},
   {AND:[{providerMetadata:{path:["connectionId"],equals:connection.id}},{providerMetadata:{path:["accountPhone"],equals:accountPhone}},{OR:[{providerMetadata:{path:["messageId"],equals:targetId}},{providerMetadata:{path:["apiMessageId"],equals:targetId}},{providerMetadata:{path:["providerEditIds"],array_contains:[targetId]}}]}]},
  ]},select:{id:true}});
  // The edit can precede its original during history import. Let the durable
  // inbox retry; do not silently drop it or manufacture a separate message.
  if(!candidate)throw new Error("Mensagem original da edição ainda não disponível.");
  await tx.$queryRaw`SELECT id FROM "ServiceMessage" WHERE id=${candidate.id} FOR UPDATE`;
  const original=await tx.serviceMessage.findFirst({where:{id:candidate.id,ticket:ticketScope},include:{attachments:{select:{id:true}}}});
  if(!original)return;
  const meta=object(original.providerMetadata);
  if(meta.deletedAt)return;
  const timestamp=milliseconds(event.edit!.timestamp);
  if(!Number.isFinite(timestamp)||timestamp<=0)return;
  const previous=typeof meta.providerEditedAt==="string"?Date.parse(meta.providerEditedAt):0;
  if(previous>=timestamp)return;
  // HD copies replace the attachment reference, without changing its stable ID,
  // cached file, caption, author or original delivery timestamp.
  if(event.media){
   if(!original.attachments.length)return;
   await tx.serviceAttachment.updateMany({where:{messageId:original.id},data:{externalAttachmentId:`uazapi:${connection.instanceId}:${event.media.id}`,...(event.media.mimeType?{mimeType:event.media.mimeType}:{})}});
  }
  let body=event.body;
  if(event.fromMe&&original.fromName&&original.fromEmail!==recipientEmail){
   const prefix=signedWhatsappText(original.fromName,"");
   if(body.startsWith(prefix))body=body.slice(prefix.length);
  }
  const localEditAt=typeof meta.editedAt==="string"?Date.parse(meta.editedAt):0;
  const updateText=!event.media&&!(localEditAt>timestamp&&body!==original.textBody);
  const editedAt=new Date(timestamp).toISOString();
  const aliases=Array.isArray(meta.providerEditIds)?meta.providerEditIds.filter((id):id is string=>typeof id==="string"):[];
  await tx.serviceMessage.update({where:{id:original.id},data:{
   ...(updateText?{textBody:body}:{}),
   providerMetadata:{...meta,providerEditedAt:editedAt,providerEditIds:Array.from(new Set([...aliases,event.id])).slice(-100),...(!event.media?{editedAt:localEditAt>timestamp?meta.editedAt:editedAt}:{})} as Prisma.InputJsonObject,
  }});
  const latest=await tx.serviceMessage.findFirst({where:{ticketId:original.ticketId,direction:{not:"INTERNAL"}},orderBy:[{receivedAt:"desc"},{id:"desc"}],select:{id:true}});
  await tx.serviceTicket.update({where:{id:original.ticketId},data:{updatedAt:new Date(),...(updateText&&latest?.id===original.id?{snippet:body.slice(0,220)}:{})}});
 });
}
