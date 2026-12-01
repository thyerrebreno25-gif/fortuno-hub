import "server-only";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/lib/supabase/admin";
import { canManageOnboarding } from "./auth/onboarding-auth";
import { jsonData,normalizeProject,transitionParticipant,type StoredTransitionAttachment } from "./transition-server";
import { canWorkTask,isTransition,TransitionError } from "./transition-workflow";

const BUCKET="onboarding-attachments";
export const MAX_TRANSITION_FILE_SIZE=4*1024*1024;
const extensions=new Set(["pdf","doc","docx","xls","xlsx","csv","xml","txt","png","jpg","jpeg","webp","zip"]);
type Member={organizationId:string;userId:string;role:string};
function findTask(project:ReturnType<typeof normalizeProject>,taskId:string){for(const stage of project.stages){const task=stage.tasks.find(task=>task.id===taskId);if(task)return {task,stage};}throw new TransitionError("Item não encontrado.",404);}
export function validateTransitionFile(file:File) {
  if(!file.size||file.size>MAX_TRANSITION_FILE_SIZE)throw new TransitionError("Selecione um arquivo de até 4 MB.");
  if(!extensions.has(file.name.split(".").pop()?.toLowerCase()||""))throw new TransitionError("Use PDF, documentos, planilhas, XML, imagens ou ZIP.");
}
function attachmentRows(value:unknown):StoredTransitionAttachment[]{const data=value as {attachments?:StoredTransitionAttachment[]}|null;return Array.isArray(data?.attachments)?data.attachments:[];}
export async function uploadTransitionFile(member:Member,id:string,taskId:string,file:File) {
  validateTransitionFile(file);
  const initial=await prisma.onboarding.findFirst({where:{id,organizationId:member.organizationId}});if(!initial)throw new TransitionError("Processo não encontrado.",404);
  const project=normalizeProject(initial),{stage}=findTask(project,taskId);
  if(!isTransition(project)||!canWorkTask(project,stage.id,taskId,member.userId))throw new TransitionError("Somente o responsável pode anexar documentos à etapa liberada.",403);
  const admin=createAdminClient();if(!admin)throw new TransitionError("Armazenamento de documentos indisponível.",503);
  const {data:buckets,error:bucketError}=await admin.storage.listBuckets();if(bucketError)throw bucketError;
  const bucket=buckets.find(bucket=>bucket.id===BUCKET);
  if(bucket?.public)throw new TransitionError("O armazenamento de documentos precisa ser privado.",503);
  if(!bucket){const {error}=await admin.storage.createBucket(BUCKET,{public:false,fileSizeLimit:MAX_TRANSITION_FILE_SIZE});if(error&&!error.message.toLowerCase().includes("exist"))throw error;}
  const fileId=crypto.randomUUID(),safe=file.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9._-]/g,"-").slice(-100)||"documento";
  const storagePath=`${member.organizationId}/${id}/${taskId}/${fileId}-${safe}`;
  const {error}=await admin.storage.from(BUCKET).upload(storagePath,Buffer.from(await file.arrayBuffer()),{contentType:file.type||"application/octet-stream",upsert:false});if(error)throw error;
  try {
    return await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Onboarding" WHERE id=${id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
      const current=await tx.onboarding.findFirst({where:{id,organizationId:member.organizationId}});if(!current)throw new TransitionError("Processo não encontrado.",404);
      const latest=normalizeProject(current);
      if(!canWorkTask(latest,stage.id,taskId,member.userId))throw new TransitionError("A etapa foi finalizada durante o envio. Atualize o processo.",409);
      const attachments=attachmentRows(current.projectData);if(attachments.length>=100)throw new TransitionError("O processo atingiu o limite de 100 documentos.",409);
      const attachment:StoredTransitionAttachment={id:fileId,taskId,name:file.name.slice(0,240),size:file.size,mimeType:file.type||"application/octet-stream",uploadedById:member.userId,createdAt:new Date().toISOString(),storagePath};
      const row=await tx.onboarding.update({where:{id},data:{projectData:jsonData({...current.projectData as object,attachments:[...attachments,attachment]})}});
      await tx.onboardingHistory.create({data:{onboardingId:id,userId:member.userId,action:"ATTACHMENT_ADDED",entity:"ONBOARDING_PROJECT",entityId:fileId,afterData:jsonData({taskId,name:attachment.name,size:attachment.size})}});
      return normalizeProject(row);
    });
  }catch(error){await admin.storage.from(BUCKET).remove([storagePath]);throw error;}
}
export async function transitionFileUrl(member:Member,id:string,attachmentId:string) {
  const row=await prisma.onboarding.findFirst({where:{id,organizationId:member.organizationId}});if(!row)throw new TransitionError("Documento não encontrado.",404);
  const project=normalizeProject(row);
  if(!isTransition(project)||!(canManageOnboarding(member.role)||row.createdById===member.userId||transitionParticipant(project,member.userId)))throw new TransitionError("Documento não encontrado.",404);
  const file=attachmentRows(row.projectData).find(file=>file.id===attachmentId);
  if(!file||!file.storagePath.startsWith(`${member.organizationId}/${id}/`))throw new TransitionError("Documento não encontrado.",404);
  const admin=createAdminClient();if(!admin)throw new TransitionError("Armazenamento indisponível.",503);
  const {data,error}=await admin.storage.from(BUCKET).createSignedUrl(file.storagePath,60,{download:file.name});if(error||!data?.signedUrl)throw new TransitionError("Não foi possível abrir o documento.",503);
  return data.signedUrl;
}
