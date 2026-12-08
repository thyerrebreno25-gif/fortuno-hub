import {randomUUID} from 'node:crypto';
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {createAdminClient} from '@/lib/supabase/admin';
import {getOperationMember} from '@/modules/operations/auth';
import {trackingMonthInput as monthInput,type ObligationDocument,type ObligationRow} from '@/modules/obligations/model';
import {ObligationError,requireObligationClient} from '@/modules/obligations/access';
import {changeObligation} from '@/modules/obligations/server';
const bucket='operation-attachments';
const fail=(error:unknown)=>NextResponse.json({error:error instanceof ObligationError?error.message:'Não foi possível registrar o documento. Atualize a tela e tente novamente.'},{status:error instanceof ObligationError?error.status:400});
export async function GET(request:Request){try{
 const member=await getOperationMember("OBLIGATIONS");if(!member)throw new ObligationError('Sem acesso.',403);const params=new URL(request.url).searchParams,clientId=params.get('clientId')||'';await requireObligationClient(member,clientId);
 if(params.get('documentId')){
  const rows=await prisma.$queryRaw<ObligationRow[]>`SELECT * FROM "HubObligation" WHERE "organizationId"=${member.organizationId} AND "clientId"=${clientId} AND id=${params.get('obligationId')||''}`;
  const doc=rows[0]?.documents.find(row=>row.id===params.get('documentId'));if(!doc)throw new ObligationError('Documento não encontrado.',404);
  if(doc.source!=='UPLOAD')return NextResponse.redirect(new URL(doc.source==='WHATSAPP'?`/api/whatsapp/${doc.ticketId}/attachments/${doc.attachmentId}`:`/api/atendimento/${doc.ticketId}/attachments/${doc.attachmentId}`,request.url));
  if(!doc.path?.startsWith(`obligations/${member.organizationId}/${clientId}/`))throw new ObligationError('Documento inválido.',404);
  const admin=createAdminClient();if(!admin)throw new ObligationError('Armazenamento indisponível.',503);const {data,error}=await admin.storage.from(bucket).download(doc.path);if(error||!data)throw new ObligationError('Arquivo indisponível.',404);
  return new Response(await data.arrayBuffer(),{headers:{'Content-Type':doc.mimeType,'Content-Disposition':`attachment; filename="documento"; filename*=UTF-8''${encodeURIComponent(doc.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 const attachments=await prisma.serviceAttachment.findMany({where:{message:{ticket:{organizationId:member.organizationId,clientId,source:{in:['WHATSAPP_API','GMAIL']}}}},select:{id:true,name:true,mimeType:true,message:{select:{receivedAt:true,ticketId:true,ticket:{select:{source:true}}}}},orderBy:{createdAt:'desc'},take:100});
 return NextResponse.json({items:attachments.map(row=>({id:row.id,name:row.name,mimeType:row.mimeType,receivedAt:row.message.receivedAt,source:row.message.ticket.source==='WHATSAPP_API'?'WHATSAPP':'EMAIL',ticketId:row.message.ticketId}))},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}}
export async function POST(request:Request){let uploaded:string|null=null;try{
 const member=await getOperationMember("OBLIGATIONS");if(!member)throw new ObligationError('Sem acesso.',403);const form=await request.formData(),clientId=String(form.get('clientId')||''),month=monthInput.parse(form.get('month')),kind=String(form.get('kind')||''),revision=Number(form.get('revision'));
 if(!kind||kind.length>80||!Number.isInteger(revision)||revision<0)throw new ObligationError('Confira os dados da obrigação.');await requireObligationClient(member,clientId,true);
 const file=form.get('file'),attachmentId=String(form.get('attachmentId')||''),now=new Date().toISOString();let document:ObligationDocument;
 if(attachmentId){const existing=await prisma.serviceAttachment.findFirst({where:{id:attachmentId,message:{ticket:{organizationId:member.organizationId,clientId,source:{in:['WHATSAPP_API','GMAIL']}}}},select:{id:true,name:true,mimeType:true,message:{select:{ticketId:true,receivedAt:true,ticket:{select:{source:true}}}}}});if(!existing)throw new ObligationError('O documento não pertence a este cliente.',404);document={id:'source:'+existing.id,name:existing.name,mimeType:existing.mimeType||'application/octet-stream',source:existing.message.ticket.source==='WHATSAPP_API'?'WHATSAPP':'EMAIL',attachmentId:existing.id,ticketId:existing.message.ticketId,receivedAt:existing.message.receivedAt.toISOString(),registeredBy:member.userId};}
 else{
  if(!(file instanceof File)||!file.size||file.size>4*1024*1024)throw new ObligationError('Selecione PDF, PNG ou JPEG de até 4 MB.');
  const bytes=Buffer.from(await file.arrayBuffer());const mime=bytes.subarray(0,5).toString()==='%PDF-'?'application/pdf':bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':bytes.subarray(0,3).toString('hex')==='ffd8ff'?'image/jpeg':null;if(!mime)throw new ObligationError('Formato inválido. Use PDF, PNG ou JPEG.');
  const admin=createAdminClient();if(!admin)throw new ObligationError('Armazenamento indisponível.',503);const id=randomUUID(),path=`obligations/${member.organizationId}/${clientId}/${month}/${id}`;
  const configured=await admin.storage.getBucket(bucket);
  if(configured.data?.public)throw new ObligationError('O armazenamento de documentos precisa ser privado.',503);
  if(!configured.data){if(configured.error&&!/not found|does not exist|404/i.test(configured.error.message))throw new ObligationError('Não foi possível conferir o armazenamento privado.',503);const created=await admin.storage.createBucket(bucket,{public:false,fileSizeLimit:25*1024*1024});if(created.error&&!/already exists|duplicate/i.test(created.error.message))throw new ObligationError('Não foi possível preparar o armazenamento privado.',503);}
  const result=await admin.storage.from(bucket).upload(path,bytes,{contentType:mime,upsert:false});if(result.error)throw new ObligationError('Não foi possível guardar o documento. Tente novamente.',503);uploaded=path;
  document={id,name:file.name.replace(/[\r\n/\\]/g,'_').slice(-160),mimeType:mime,source:'UPLOAD',path,receivedAt:now,registeredBy:member.userId};
 }
 const result=await changeObligation(member,{clientId,month,kind,revision,action:'receive',document});return NextResponse.json(result);
 }catch(error){if(uploaded){const admin=createAdminClient();await admin?.storage.from(bucket).remove([uploaded]);}return fail(error);}}
