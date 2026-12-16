import {createAdminClient} from "@/lib/supabase/admin";
export type CompletionDocument={name:string;storagePath:string};
export type CompletionDownload={name:string;url:string};
export const COMPLETION_DOWNLOAD_SECONDS=30*24*60*60;
/** Each capability grants only one existing object; it is never a Hub login or route. */
export async function completionDocumentDownloads(input:{organizationId:string;activityId:string;documents:CompletionDocument[]}):Promise<CompletionDownload[]>{
 if(!input.documents.length)return [];
 const prefix=input.organizationId+"/"+input.activityId+"/";
 for(const doc of input.documents){
  if(!doc.name||!doc.storagePath.startsWith(prefix)||doc.storagePath.split("/").some(p=>p==="."||p==="..")||doc.storagePath.includes("\\"))throw new Error("Referência de documento inválida.");
 }
 const admin=createAdminClient();
 if(!admin)throw new Error("Armazenamento de documentos indisponível.");
 const result:CompletionDownload[]=[];
 for(const doc of input.documents){
  const {data,error}=await admin.storage.from("operation-attachments").createSignedUrl(doc.storagePath,COMPLETION_DOWNLOAD_SECONDS,{download:doc.name});
  if(error||!data?.signedUrl)throw new Error("Não foi possível preparar o download dos documentos. Nenhum link interno foi enviado.");
  const url=new URL(data.signedUrl);
  const storageOrigin=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
  if(url.protocol!=="https:"||url.origin!==storageOrigin||!url.pathname.startsWith("/storage/v1/object/sign/operation-attachments/"))throw new Error("Endereço de download inválido.");
  result.push({name:doc.name,url:url.toString()});
 }
 return result;
}
