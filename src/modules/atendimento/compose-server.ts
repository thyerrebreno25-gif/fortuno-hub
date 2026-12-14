import "server-only";
import {createHash,randomUUID} from "node:crypto";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {createAdminClient} from "@/lib/supabase/admin";
import {getServiceCenterMember,getServiceCenterPermission} from "./auth";
import {getValidAccessToken,gmailFetch,GmailApiError} from "./gmail/client";
import {buildEmailMime,type EmailAttachment} from "./email-signatures/mime";
import {buildEmailSignature} from "./email-signatures/signature";
import {composeFileInfo,emailRecipients,renderEmailContent} from "./compose-content";
function validateInput<T>(fn:()=>T):T{try{return fn();}catch(error){throw new EmailComposeError(error instanceof Error?error.message:"Revise o conteúdo do e-mail.");}}
export const EMAIL_OUTBOX_BUCKET="email-outbox";
const TOTAL_BYTES=24*1024*1024;
type FileRef={id:string;name:string;size:number;mimeType:string;path:string};
type Payload={to:string[];cc:string[];bcc:string[];subject:string;text:string;html:string;clientId:string|null;includeSignature:boolean;files:FileRef[]};
type Draft={id:string;organizationId:string;userId:string;connectionId:string;status:string;attachments:FileRef[];payload:Payload|null;payloadHash:string|null;providerMessageId:string|null;providerThreadId:string|null;ticketId:string|null;createdAt:Date};
export class EmailComposeError extends Error{constructor(message:string,public status=400,public code?:string){super(message);}}
export async function emailComposeAccess(){
 const member=await getServiceCenterMember();if(!member?.active)throw new EmailComposeError("Sessão inválida.",401);
 const permission=await getServiceCenterPermission(member.organizationId,member.role);
 if(!permission.canView||!permission.canCreate)throw new EmailComposeError("Sem permissão para escrever novos e-mails.",403);
 return member;
}
type Member=Awaited<ReturnType<typeof emailComposeAccess>>;
async function ownedDraft(member:Member,id:string){
 const [draft]=await prisma.$queryRaw<Draft[]>(Prisma.sql`SELECT * FROM "EmailComposeDraft" WHERE id=${id} AND "organizationId"=${member.organizationId} AND "userId"=${member.userId}`);
 if(!draft)throw new EmailComposeError("Rascunho não encontrado.",404);
 return draft;
}
async function draftConnection(member:Member,draft:Draft){
 const connection=await prisma.emailConnection.findFirst({where:{id:draft.connectionId,organizationId:member.organizationId,provider:"GMAIL",active:true}});
 if(!connection)throw new EmailComposeError("A conta Gmail usada neste rascunho não está conectada.",409);
 return connection;
}
async function privateStorage(){
 const admin=createAdminClient();if(!admin)throw new EmailComposeError("Armazenamento de anexos indisponível.",503);
 const result=await admin.storage.getBucket(EMAIL_OUTBOX_BUCKET);
 if(result.data?.public)throw new EmailComposeError("O armazenamento de anexos precisa ser privado.",503);
 if(!result.data){
  if(result.error&&!/not found|does not exist|404/i.test(result.error.message))throw new EmailComposeError("Não foi possível consultar os anexos privados.",503);
  const created=await admin.storage.createBucket(EMAIL_OUTBOX_BUCKET,{public:false,fileSizeLimit:15*1024*1024});
  if(created.error&&!/already exists|duplicate/i.test(created.error.message))throw new EmailComposeError("Não foi possível preparar os anexos.",503);
 }
 return admin.storage.from(EMAIL_OUTBOX_BUCKET);
}
export async function createEmailDraft(member:Member){
 const connection=await prisma.emailConnection.findFirst({where:{organizationId:member.organizationId,provider:"GMAIL",active:true},orderBy:{updatedAt:"desc"},select:{id:true,email:true}});
 if(!connection)throw new EmailComposeError("Conecte a caixa Gmail antes de escrever um e-mail.",409);
 const [count]=await prisma.$queryRaw<Array<{total:number}>>(Prisma.sql`SELECT COUNT(*)::int AS total FROM "EmailComposeDraft" WHERE "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND "createdAt">CURRENT_TIMESTAMP-INTERVAL '1 hour'`);
 if(count?.total>=100)throw new EmailComposeError("Limite de novos rascunhos atingido. Tente mais tarde.",429);
 const id=randomUUID();
 await prisma.$executeRaw(Prisma.sql`INSERT INTO "EmailComposeDraft" (id,"organizationId","userId","connectionId") VALUES (${id},${member.organizationId},${member.userId},${connection.id})`);
 return {draftId:id,from:connection.email};
}
export async function prepareEmailAttachment(member:Member,input:{draftId:string;name:string;size:number}){
 const draft=await ownedDraft(member,input.draftId);
 if(draft.status!=="DRAFT")throw new EmailComposeError("Este envio já está em processamento.",409);
 const info=validateInput(()=>composeFileInfo(input.name,input.size)),id=randomUUID(),path=member.organizationId+"/email-outbox/"+draft.id+"/"+id;
 const storage=await privateStorage(),signed=await storage.createSignedUploadUrl(path);
 if(signed.error||!signed.data)throw new EmailComposeError("Não foi possível preparar o upload.",503);
 const file={...info,id,path};
 const changed=await prisma.$executeRaw(Prisma.sql`UPDATE "EmailComposeDraft" SET attachments=attachments||${JSON.stringify([file])}::jsonb,"updatedAt"=CURRENT_TIMESTAMP
 WHERE id=${draft.id} AND "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND status='DRAFT' AND jsonb_array_length(attachments)<40
 AND COALESCE((SELECT SUM((f->>'size')::bigint) FROM jsonb_array_elements(attachments) f),0)+${info.size}<=${TOTAL_BYTES}`);
 if(!changed)throw new EmailComposeError("Os anexos deste rascunho ultrapassam 24 MB ou o envio já começou.",409);
 return {id,path,bucket:EMAIL_OUTBOX_BUCKET,token:signed.data.token,mimeType:info.mimeType,name:info.name,size:info.size};
}
export async function removeEmailAttachment(member:Member,input:{draftId:string;attachmentId:string}){
 const changed=await prisma.$executeRaw(Prisma.sql`UPDATE "EmailComposeDraft" SET attachments=COALESCE((SELECT jsonb_agg(f) FROM jsonb_array_elements(attachments) f WHERE f->>'id'<>${input.attachmentId}),'[]'::jsonb),"updatedAt"=CURRENT_TIMESTAMP WHERE id=${input.draftId} AND "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND status='DRAFT'`);
 if(!changed)throw new EmailComposeError("Anexo não encontrado ou envio já iniciado.",409);
 return {removed:true};
}
async function finishSent(member:Member,draft:Draft,sent:{id:string;threadId:string},from:string){
 const payload=draft.payload;if(!payload)throw new EmailComposeError("Conteúdo de envio não confirmado.",409);
 const now=new Date(),peer=payload.to[0]||payload.cc[0]||from;
 return prisma.$transaction(async tx=>{
  const ticket=await tx.serviceTicket.upsert({where:{organizationId_externalThreadId:{organizationId:member.organizationId,externalThreadId:sent.threadId}},update:{},create:{organizationId:member.organizationId,externalThreadId:sent.threadId,source:"GMAIL",subject:payload.subject,senderEmail:peer,senderName:payload.to.length||payload.cc.length?peer:"Destinatários ocultos",recipientEmail:from,clientId:payload.clientId,assignedToId:member.userId,assignedAt:now,status:"WAITING_CUSTOMER",snippet:payload.text.slice(0,220),receivedAt:now,lastMessageAt:now}});
  const message=await tx.serviceMessage.upsert({where:{ticketId_externalMessageId:{ticketId:ticket.id,externalMessageId:sent.id}},update:{},create:{ticketId:ticket.id,externalMessageId:sent.id,direction:"OUTBOUND",fromEmail:from,fromName:member.user.name||member.user.email,toEmails:payload.to,ccEmails:payload.cc,subject:payload.subject,textBody:payload.text,htmlBody:payload.html,receivedAt:now,providerMetadata:{type:"GMAIL_COMPOSE",draftId:draft.id,connectionId:draft.connectionId}}});
  for(const file of payload.files)await tx.serviceAttachment.upsert({where:{id:"email_compose_"+file.id},update:{},create:{id:"email_compose_"+file.id,messageId:message.id,name:file.name,mimeType:file.mimeType,size:file.size,storagePath:file.path}});
  await tx.serviceTicketHistory.upsert({where:{id:"email_compose_"+draft.id},update:{},create:{id:"email_compose_"+draft.id,ticketId:ticket.id,userId:member.userId,type:"GMAIL_NEW_MESSAGE_SENT",message:"Novo e-mail enviado pelo Gmail"+(payload.files.length?" com "+payload.files.length+" anexo(s).":"."),metadata:{gmailMessageId:sent.id,gmailThreadId:sent.threadId}}});
  await tx.$executeRaw(Prisma.sql`UPDATE "EmailComposeDraft" SET status='SENT',"providerMessageId"=${sent.id},"providerThreadId"=${sent.threadId},"ticketId"=${ticket.id},"lastError"=NULL,"updatedAt"=CURRENT_TIMESTAMP WHERE id=${draft.id} AND "organizationId"=${member.organizationId} AND "userId"=${member.userId}`);
  return {sent:true,ticketId:ticket.id,message:"E-mail enviado com sucesso."};
 });
}
export async function sendNewEmail(member:Member,input:{draftId:string;to:unknown;cc?:unknown;bcc?:unknown;subject:unknown;content:unknown;attachmentIds?:unknown;includeSignature?:unknown;clientId?:unknown}){
 let draft=await ownedDraft(member,input.draftId);
 if(draft.status==="SENT")return {sent:true,alreadySent:true,ticketId:draft.ticketId,message:"Este e-mail já foi enviado."};
 const connection=await draftConnection(member,draft);
 const token=await getValidAccessToken(connection);
 if(draft.status!=="DRAFT"){
  if(draft.providerMessageId&&draft.providerThreadId)return finishSent(member,draft,{id:draft.providerMessageId,threadId:draft.providerThreadId},connection.email);
  // Reconcile an uncertain result using our unique RFC Message-ID; never send it again.
  const found=await gmailFetch(token,"/messages?"+new URLSearchParams({q:"in:sent rfc822msgid:fortuno."+draft.id+"@hub.fortunogestao.com.br",maxResults:"2"}));
  if(found.messages?.length===1){const sent=await gmailFetch(token,"/messages/"+encodeURIComponent(found.messages[0].id)+"?format=metadata");if(sent.id&&sent.threadId)return finishSent(member,draft,{id:sent.id,threadId:sent.threadId},connection.email);}
  throw new EmailComposeError("Envio sem confirmação. Confira a pasta Enviados do Gmail antes de repetir; este rascunho não será reenviado automaticamente.",409,"EMAIL_SEND_UNCONFIRMED");
 }
 if(Date.now()-+draft.createdAt>24*3600000)throw new EmailComposeError("O rascunho expirou. Abra uma nova mensagem.",410);
 const recipients=validateInput(()=>emailRecipients(input)),body=validateInput(()=>renderEmailContent(input.content)),subject=typeof input.subject==="string"?input.subject.trim():"";
 if(!subject||subject.length>500||/[\r\n]/.test(subject))throw new EmailComposeError("Informe um assunto válido de até 500 caracteres.");
 const ids=input.attachmentIds??[];
 if(!Array.isArray(ids)||ids.length>20||ids.some(id=>typeof id!=="string")||new Set(ids).size!==ids.length)throw new EmailComposeError("Revise os anexos selecionados.");
 const files=ids.map(id=>draft.attachments.find(f=>f.id===id));
 if(files.some(file=>!file))throw new EmailComposeError("Anexo fora deste rascunho.",403);
 const attachments=files as FileRef[];
 if(!body.text&&!attachments.length)throw new EmailComposeError("Escreva o conteúdo ou anexe um arquivo.");
 if(attachments.reduce((sum,f)=>sum+f.size,0)>TOTAL_BYTES)throw new EmailComposeError("Os anexos ultrapassam 24 MB.");
 const clientId=typeof input.clientId==="string"&&input.clientId?input.clientId:null;
 if(clientId&&!await prisma.client.findFirst({where:{id:clientId,organizationId:member.organizationId},select:{id:true}}))throw new EmailComposeError("Cliente não encontrado.",404);
 const binaries:EmailAttachment[]=[];
 if(attachments.length){
  const storage=await privateStorage();
  for(const file of attachments){
   if(!file.path.startsWith(member.organizationId+"/email-outbox/"+draft.id+"/"))throw new EmailComposeError("Anexo inválido.",403);
   const info=await storage.info(file.path);if(info.error||Number(info.data?.size)!==file.size)throw new EmailComposeError("Upload incompleto: "+file.name+". Selecione novamente o arquivo.");
   const result=await storage.download(file.path);if(result.error||!result.data||result.data.size!==file.size)throw new EmailComposeError("Não foi possível ler o anexo "+file.name+".",503);
   binaries.push({...file,base64:Buffer.from(await result.data.arrayBuffer()).toString("base64")});
  }
 }
 const includeSignature=input.includeSignature!==false,signature=includeSignature?buildEmailSignature(member.user):null;
 const payload:Payload={...recipients,subject,text:[body.text,signature?.text].filter(Boolean).join("\n\n"),html:'<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6">'+body.html+(signature?.html||"")+"</body></html>",files:attachments,includeSignature,clientId};
 const payloadHash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
 const claimed=await prisma.$executeRaw(Prisma.sql`UPDATE "EmailComposeDraft" SET status='SENDING',payload=${JSON.stringify(payload)}::jsonb,"payloadHash"=${payloadHash},"sendStartedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP WHERE id=${draft.id} AND "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND status='DRAFT'`);
 if(!claimed)throw new EmailComposeError("Este e-mail já está em processamento. Confira o envio antes de repetir.",409,"EMAIL_SEND_UNCONFIRMED");
 draft={...draft,status:"SENDING",payload,payloadHash};
 let accepted:{id:string;threadId:string};
 try{
  const mime=buildEmailMime({from:connection.email,to:payload.to.join(", ")||"undisclosed-recipients:;",cc:payload.cc.join(", "),bcc:payload.bcc.join(", "),outboundMessageId:"<fortuno."+draft.id+"@hub.fortunogestao.com.br>",subject,text:payload.text,html:payload.html,attachments:binaries,inlineImages:signature?.inlineImages||[]});
  const sent=await gmailFetch(token,"/messages/send",{method:"POST",body:JSON.stringify({raw:Buffer.from(mime,"utf8").toString("base64url")})});
  if(!sent.id||!sent.threadId)throw Error("Envio sem confirmação.");
  accepted={id:sent.id,threadId:sent.threadId};
 }catch(error){
  const rejected=error instanceof GmailApiError&&error.status>=400&&error.status<500;
  await prisma.$executeRaw(Prisma.sql`UPDATE "EmailComposeDraft" SET status=${rejected?"DRAFT":"UNCONFIRMED"},"lastError"=${rejected?"O Gmail recusou o envio. Revise os destinatários, os anexos e a conexão.":"Envio sem confirmação; conferir antes de repetir."},"updatedAt"=CURRENT_TIMESTAMP WHERE id=${draft.id} AND status='SENDING'`);
  throw new EmailComposeError(rejected?"O Gmail recusou o envio. Revise os destinatários, os anexos e a conexão.":"Envio sem confirmação. Use Conferir envio antes de tentar novamente.",502,rejected?undefined:"EMAIL_SEND_UNCONFIRMED");
 }
 try{
 // Keep the provider receipt even if creating the local conversation temporarily fails.
 await prisma.$executeRaw(Prisma.sql`UPDATE "EmailComposeDraft" SET "providerMessageId"=${accepted.id},"providerThreadId"=${accepted.threadId},"updatedAt"=CURRENT_TIMESTAMP WHERE id=${draft.id}`);
 return await finishSent(member,draft,accepted,connection.email);
 }catch{throw new EmailComposeError("O Gmail confirmou o envio, mas o registro no Hub ainda não terminou. Use Conferir envio; a mensagem não será reenviada.",503,"EMAIL_SEND_UNCONFIRMED");}
}
