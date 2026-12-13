
import "server-only";
import {runMediaArchiveBatch} from "./media-archive-lease";
import {createHash,randomUUID} from "node:crypto";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {createAdminClient} from "@/lib/supabase/admin";
import {downloadUazapiMediaStream,WhatsAppMediaUnavailableError} from "./uazapi-server";
import {MAX_ARCHIVED_MEDIA_BYTES,type RemoteMediaStream} from "./media-stream";
import {previewMime} from "./media";
import {object,text} from "./uazapi";
export const WHATSAPP_ARCHIVE_BUCKET="whatsapp-archive";
export const archivedMediaBucket=(org:string,path:string)=>path.startsWith(org+"/whatsapp-archive/")?WHATSAPP_ARCHIVE_BUCKET:"whatsapp-attachments";
type Job={attachmentId:string;organizationId:string;connectionId:string|null;accountRecipient:string;attempts:number;leaseId:string};
export function archiveRetry(attempts:number,missing:boolean,now=new Date()){
 const terminal=missing&&attempts>=3;
 return {status:terminal?"UNAVAILABLE":"RETRY",nextAttemptAt:new Date(+now+(terminal?86400:attempts===1?60:attempts<4?300:attempts<8?3600:86400)*1000),
  lastError:missing?"A integração não disponibilizou o arquivo original; a cópia ainda não foi preservada.":"Não foi possível confirmar a cópia privada do anexo. Nova tentativa agendada."};
}
export const archiveObjectPath=(org:string,account:string,id:string)=>org+"/whatsapp-archive/"+createHash("sha256").update(JSON.stringify([org,account,id])).digest("hex")+"/original";
async function archiveStorage(){
 const admin=createAdminClient();if(!admin)throw Error("Armazenamento privado não configurado.");
 const result=await admin.storage.getBucket(WHATSAPP_ARCHIVE_BUCKET);
 if(result.data?.public)throw Error("O armazenamento de anexos precisa ser privado.");
 if(!result.data){
  if(result.error&&!/not found|does not exist|404/i.test(result.error.message))throw Error("Não foi possível conferir o armazenamento privado.");
  // No MIME allowlist and no per-file 25 MB outgoing limit. Hosting capacity is
  // checked by Storage; rejected uploads remain visible and are retried.
  const created=await admin.storage.createBucket(WHATSAPP_ARCHIVE_BUCKET,{public:false});
  if(created.error&&!/already exists|duplicate/i.test(created.error.message))throw Error("Não foi possível preparar o armazenamento privado.");
 }
 return admin.storage;
}
function privateMime(prefix:Uint8Array,declared:string){
 if(new TextDecoder().decode(prefix.slice(0,5))==="%PDF-")return "application/pdf";
 return previewMime(prefix,declared)||(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(declared)&&!/(?:html|javascript|svg)/i.test(declared)?declared:"application/octet-stream");
}
async function saveStream(storage:Awaited<ReturnType<typeof archiveStorage>>,path:string,file:RemoteMediaStream){
 const reader=file.body.getReader(),first=await reader.read();if(first.done||!first.value.length)throw Error("O arquivo recebido está vazio.");
 let size=0;const hash=createHash("sha256"),mimeType=privateMime(first.value,file.mimeType);let done=false;
 const accept=(chunk:Uint8Array)=>{size+=chunk.length;if(size>MAX_ARCHIVED_MEDIA_BYTES)throw Error("Arquivo maior que o limite de mídia do WhatsApp.");hash.update(chunk);return chunk;};
 const stream=new ReadableStream<Uint8Array>({
  start(controller){try{controller.enqueue(accept(first.value));}catch(e){controller.error(e);void reader.cancel();}},
  async pull(controller){try{const part=await reader.read();if(part.done){done=true;if(file.size!==null&&file.size!==size)throw Error("Download incompleto.");controller.close();return;}controller.enqueue(accept(part.value));}catch(e){controller.error(e);await reader.cancel().catch(()=>{});}},
  cancel(reason){return reader.cancel(reason);}
 });
 const uploaded=await storage.from(WHATSAPP_ARCHIVE_BUCKET).upload(path,stream,{contentType:mimeType,upsert:false,cacheControl:"31536000"});
 if(uploaded.error){await reader.cancel().catch(()=>{});throw Error("O armazenamento não confirmou a cópia do arquivo.");}
 if(!done||!size)throw Error("O armazenamento não confirmou o conteúdo completo.");
 // Confirm the object before changing the attachment's authoritative pointer.
 const info=await storage.from(WHATSAPP_ARCHIVE_BUCKET).info(path);
 if(info.error||!info.data||Number(info.data.size)!==size)throw Error("A cópia armazenada não passou na conferência de tamanho.");
 return {size,mimeType,sha256:hash.digest("hex")};
}
async function processJob(job:Job,storage:Awaited<ReturnType<typeof archiveStorage>>,remainingMs:number){
 const attachment=await prisma.serviceAttachment.findFirst({where:{id:job.attachmentId,message:{ticket:{organizationId:job.organizationId,source:"WHATSAPP_API",recipientEmail:job.accountRecipient}}},select:{id:true,storagePath:true,externalAttachmentId:true,mimeType:true,size:true,message:{select:{ticketId:true,providerMetadata:true}}}});
 if(!attachment)throw Error("Anexo fora do escopo da fila.");
 let path=attachment.storagePath,bucket=path?archivedMediaBucket(job.organizationId,path):WHATSAPP_ARCHIVE_BUCKET,details:{size:number;mimeType:string;sha256:string|null};
 if(path){
  if(!path.startsWith(job.organizationId+"/"))throw Error("Referência privada inválida.");
  const info=await storage.from(bucket).info(path);if(info.error||!info.data)throw Error("A cópia privada não pôde ser confirmada.");
  details={size:Number(info.data.size)||attachment.size||0,mimeType:attachment.mimeType||info.data.contentType||"application/octet-stream",sha256:null};
 }else{
  const connection=await prisma.whatsAppConnection.findFirst({where:{id:job.connectionId||undefined,organizationId:job.organizationId},select:{id:true,phone:true,instanceId:true,status:true,expiresAt:true}});
  if(!connection||!connection.phone||job.accountRecipient!==`wa-account:${connection.id}:${connection.phone}`||connection.status!=="CONNECTED"||connection.expiresAt&&connection.expiresAt<new Date())throw Error("A conta original não está conectada.");
  if(!attachment.externalAttachmentId?.startsWith("uazapi:"))throw Error("Origem indisponível.");
  const metadata=object(attachment.message.providerMetadata),parts=attachment.externalAttachmentId.split(":").slice(2);
  const original=text(metadata.messageId,250)||parts.at(-1)||"",apiId=text(metadata.apiMessageId,250)||parts.join(":");
  path=archiveObjectPath(job.organizationId,job.accountRecipient,job.attachmentId);
  const prior=await storage.from(WHATSAPP_ARCHIVE_BUCKET).info(path);
  if(prior.data&&!prior.error&&Number(prior.data.size)>0){
   details={size:Number(prior.data.size),mimeType:prior.data.contentType||attachment.mimeType||"application/octet-stream",sha256:null};
  }else{
   const file=await downloadUazapiMediaStream(job.organizationId,`uazapi:${connection.instanceId}:${apiId||original}`,{chatId:text(metadata.chatId,150),messageId:original},AbortSignal.timeout(Math.max(1000,Math.min(80000,remainingMs))),{id:connection.id,phone:connection.phone});
   details=await saveStream(storage,path,file);
  }
  bucket=WHATSAPP_ARCHIVE_BUCKET;
 }
 const confirmedPath=path;
 await prisma.$transaction(async tx=>{
  const changed=await tx.serviceAttachment.updateMany({where:{id:job.attachmentId,storagePath:attachment.storagePath,message:{ticket:{organizationId:job.organizationId,source:"WHATSAPP_API",recipientEmail:job.accountRecipient}}},data:{storagePath:confirmedPath,size:details.size,mimeType:details.mimeType}});
  if(!changed.count)throw Error("O anexo foi atualizado durante a preservação.");
  await tx.serviceTicket.updateMany({where:{id:attachment.message.ticketId,organizationId:job.organizationId,recipientEmail:job.accountRecipient},data:{updatedAt:new Date()}});
  const saved=await tx.$executeRaw(Prisma.sql`UPDATE "WhatsAppMediaArchive" SET status='SAVED',"storageBucket"=${bucket},"storagePath"=${confirmedPath},sha256=COALESCE(sha256,${details.sha256}),"archivedAt"=COALESCE("archivedAt",CURRENT_TIMESTAMP),"retainUntil"=GREATEST(COALESCE("retainUntil",CURRENT_TIMESTAMP),CURRENT_TIMESTAMP+INTERVAL '6 months'),"lastError"=NULL,"leaseId"=NULL,"leaseUntil"=NULL,"updatedAt"=CURRENT_TIMESTAMP WHERE "attachmentId"=${job.attachmentId} AND "leaseId"=${job.leaseId}`);
  if(!saved)throw Error("A tentativa de preservação foi substituída por outra.");
 });
}
export async function processWhatsAppMediaArchives(connectionId?:string,options:{attachmentId?:string;budgetMs?:number;maxFiles?:number}={}){
 const started=Date.now(),budget=options.budgetMs||85000,maxFiles=options.maxFiles||12;let processed=0;let storagePromise:ReturnType<typeof archiveStorage>|undefined;
 async function worker(){
  while(processed<maxFiles&&Date.now()-started<budget-5000){
   processed++;
   const leaseId=randomUUID();
   const [job]=await prisma.$queryRaw<Job[]>(Prisma.sql`WITH candidate AS (
    SELECT "attachmentId" FROM "WhatsAppMediaArchive" WHERE (status IN ('PENDING','RETRY') OR status='UNAVAILABLE' AND "createdAt">CURRENT_TIMESTAMP-INTERVAL '6 months' OR status='PROCESSING' AND "leaseUntil"<CURRENT_TIMESTAMP)
     AND "nextAttemptAt"<=CURRENT_TIMESTAMP AND ("leaseUntil" IS NULL OR "leaseUntil"<CURRENT_TIMESTAMP)
     AND (${connectionId||null}::text IS NULL OR "connectionId"=${connectionId||null}) AND (${options.attachmentId||null}::text IS NULL OR "attachmentId"=${options.attachmentId||null})
    ORDER BY priority DESC,"createdAt" DESC LIMIT 1 FOR UPDATE SKIP LOCKED
   ) UPDATE "WhatsAppMediaArchive" q SET status='PROCESSING',"leaseId"=${leaseId},"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '3 minutes',attempts=attempts+1,"updatedAt"=CURRENT_TIMESTAMP
   FROM candidate WHERE q."attachmentId"=candidate."attachmentId" RETURNING q.*`);
   if(!job)return;
   try{await processJob(job,await(storagePromise ||= archiveStorage()),budget-(Date.now()-started));}
   catch(error){
    const retry=archiveRetry(job.attempts,error instanceof WhatsAppMediaUnavailableError);
    await prisma.$executeRaw(Prisma.sql`UPDATE "WhatsAppMediaArchive" SET status=${retry.status},"nextAttemptAt"=${retry.nextAttemptAt},"lastError"=${retry.lastError},"leaseId"=NULL,"leaseUntil"=NULL,"updatedAt"=CURRENT_TIMESTAMP WHERE "attachmentId"=${job.attachmentId} AND "leaseId"=${leaseId}`).catch(()=>undefined);
   }
  }
 }
 await runMediaArchiveBatch(async()=>{await Promise.all([worker(),worker()]);});
}
export async function prioritizeWhatsAppArchive(attachmentId:string,organizationId:string){
 await prisma.$executeRaw(Prisma.sql`UPDATE "WhatsAppMediaArchive" SET status=CASE WHEN status='PROCESSING' AND "leaseUntil">CURRENT_TIMESTAMP THEN status ELSE 'PENDING' END,priority=200,"nextAttemptAt"=CURRENT_TIMESTAMP WHERE "attachmentId"=${attachmentId} AND "organizationId"=${organizationId} AND status<>'SAVED'`);
}
