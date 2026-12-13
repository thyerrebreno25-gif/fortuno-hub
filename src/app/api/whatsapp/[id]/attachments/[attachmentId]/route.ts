import {createHash} from "node:crypto";
import {imageDownload} from "@/modules/whatsapp/image-download";
import {WHATSAPP_ARCHIVE_BUCKET,prioritizeWhatsAppArchive} from "@/modules/whatsapp/media-archive";
import { currentWhatsAppAccount, accountMessageWhere,archivedAccountTicketWhere } from "@/modules/whatsapp/account-scope";
import {createAdminClient} from "@/lib/supabase/admin";
import {WHATSAPP_FILES_BUCKET,WHATSAPP_FILE_LIMIT} from "@/modules/whatsapp/outbound-files";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getServiceCenterMember,
  getWhatsAppPermission,
} from "@/modules/atendimento/auth";
import { downloadUazapiMedia,WhatsAppMediaUnavailableError } from "@/modules/whatsapp/uazapi-server";
import {object,text} from "@/modules/whatsapp/uazapi";
import { byteRange, previewMime } from "@/modules/whatsapp/media";
import { resolveWhatsappTicketId } from "@/modules/whatsapp/server";

type Context = {
  params: Promise<{ id: string; attachmentId: string }>;
};

export const runtime = "nodejs";
export const maxDuration=60;

export async function GET(request: Request, context: Context) {
  const member = await getServiceCenterMember();
  if (!member) {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  const permission = await getWhatsAppPermission(
    member.organizationId,
    member.role,
  );
  if (!permission.canView) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id, attachmentId } = await context.params;
  const ticketId = await resolveWhatsappTicketId(id, member.organizationId,undefined,{allowDisconnected:true});
  const account=await currentWhatsAppAccount(member.organizationId);
  const attachmentWhere={id:attachmentId,message:{ticketId,...accountMessageWhere(account.connection),ticket:archivedAccountTicketWhere(member.organizationId,account.connection)}};
  const attachment=await prisma.serviceAttachment.findFirst({where:attachmentWhere,select:{name:true,mimeType:true,externalAttachmentId:true,storagePath:true,message:{select:{providerMetadata:true}}}});

  if (!attachment || !attachment.externalAttachmentId && !attachment.storagePath) {
    return NextResponse.json(
      { error: "Anexo não encontrado." },
      { status: 404 },
    );
  }

  try {
    const preview = new URL(request.url).searchParams.get("preview") === "1";
    if(attachment.storagePath?.startsWith(member.organizationId+"/whatsapp-archive/")){
      if(preview&&!/^(image\/(jpeg|png|webp|gif|avif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|application\/pdf)$/.test(attachment.mimeType||""))return NextResponse.json({error:"Este formato está disponível somente para download."},{status:415});
      const result=await createAdminClient()?.storage.from(WHATSAPP_ARCHIVE_BUCKET).createSignedUrl(attachment.storagePath,120,preview?undefined:{download:attachment.name||"anexo-whatsapp"});
      if(result?.error||!result?.data)throw Error("Não foi possível abrir a cópia privada do arquivo.");
      return new Response(null,{status:307,headers:{Location:result.data.signedUrl,"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
    }
    let file;
    if(attachment.storagePath){
      if(!attachment.storagePath.startsWith(`${member.organizationId}/`))throw new Error("Anexo indisponível nesta conversa.");
      const stored=await createAdminClient()?.storage.from(WHATSAPP_FILES_BUCKET).download(attachment.storagePath);
      if(!stored?.data||stored.error||stored.data.size>WHATSAPP_FILE_LIMIT)throw new Error("Não foi possível baixar o anexo privado.");
      file={body:new Uint8Array(await stored.data.arrayBuffer()),mimeType:attachment.mimeType||"",size:stored.data.size};
    }else{
      if (!attachment.externalAttachmentId?.startsWith("uazapi:")) throw new Error("Anexo da integração anterior. Consulte o arquivo no WhatsApp original.");
      const metadata=object(attachment.message?.providerMetadata);
      await prioritizeWhatsAppArchive(attachmentId,member.organizationId).catch(()=>undefined);
      file = await downloadUazapiMedia(member.organizationId, attachment.externalAttachmentId,{chatId:text(metadata.chatId,150),messageId:text(metadata.messageId,200)});
    }
    let safeMime = previewMime(file.body, file.mimeType || attachment.mimeType || "");
    if(!attachment.storagePath){
      // Recovery on demand preserves every file type too. The independent queue
      // saves unopened files; a temporary storage failure must not block this download.
      try{
        const storage=createAdminClient()?.storage.from(WHATSAPP_FILES_BUCKET);
        if(storage){
          const digest=createHash("sha256").update(attachmentId).update(file.body).digest("hex");
          const storagePath=`${member.organizationId}/whatsapp-received/${digest}/original`;
          const saved=await storage.upload(storagePath,file.body,{contentType:safeMime||file.mimeType||attachment.mimeType||"application/octet-stream",upsert:true});
          if(!saved.error)await prisma.serviceAttachment.updateMany({where:{...attachmentWhere,externalAttachmentId:attachment.externalAttachmentId,storagePath:null},data:{storagePath,mimeType:safeMime||file.mimeType||attachment.mimeType||"application/octet-stream",size:file.body.length}});
        }
      }catch{console.warn("Não foi possível preservar a cópia privada da imagem do WhatsApp.");}
    }
    if (preview && !safeMime) return NextResponse.json({ error: "Este formato está disponível somente para download." }, { status: 415 });
    let downloadName=attachment.name;
    if(!preview&&safeMime?.startsWith("image/")){
      const converted=await imageDownload(file.body,safeMime,attachment.name);
      file={body:converted.body,mimeType:converted.mimeType,size:converted.body.length};safeMime=converted.mimeType;downloadName=converted.name;
    }
    const range = byteRange(request.headers.get("range"), file.body.length);
    if (range === false) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.body.length}` } });
    const body = range ? file.body.slice(range.start, range.end + 1) : file.body;
    const encodedName = encodeURIComponent(downloadName || "anexo-whatsapp");
    return new Response(new Uint8Array(body), {
      status: range ? 206 : 200,
      headers: {
        "Content-Type": safeMime || file.mimeType || attachment.mimeType || "application/octet-stream",
        "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${encodedName}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": preview ? "private, max-age=120" : "private, no-store",
        "Vary": "Cookie",
        "Accept-Ranges": "bytes",
        "Content-Length": String(body.length),
        ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${file.body.length}` } : {}),
      },
    });
  } catch (error) {
    if(error instanceof WhatsAppMediaUnavailableError)return NextResponse.json({error:error.message,code:error.code},{status:404,headers:{"Cache-Control":"private, no-store"}});
    console.error("Falha ao baixar anexo do WhatsApp:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível baixar o anexo.",
      },
      { status: 502 },
    );
  }
}
