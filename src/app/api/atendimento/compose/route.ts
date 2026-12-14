import {NextResponse} from "next/server";
import {z} from "zod";
import {emailComposeAccess,createEmailDraft,prepareEmailAttachment,removeEmailAttachment,sendNewEmail,EmailComposeError} from "@/modules/atendimento/compose-server";
export const runtime="nodejs";
export const maxDuration=120;
const action=z.discriminatedUnion("action",[
 z.object({action:z.literal("create")}),
 z.object({action:z.literal("prepare"),draftId:z.string().uuid(),name:z.string().min(1).max(200),size:z.number().int().positive()}),
 z.object({action:z.literal("remove"),draftId:z.string().uuid(),attachmentId:z.string().uuid()}),
 z.object({action:z.literal("send"),draftId:z.string().uuid(),to:z.array(z.string()).max(100),cc:z.array(z.string()).max(100).optional(),bcc:z.array(z.string()).max(100).optional(),subject:z.string().max(500),content:z.unknown(),attachmentIds:z.array(z.string().uuid()).max(20).optional(),includeSignature:z.boolean().optional(),clientId:z.string().max(100).nullish()}),
]);
export async function POST(request:Request){
 try{
  const member=await emailComposeAccess(),length=Number(request.headers.get("content-length")||0);
  if(length>1000000)throw new EmailComposeError("O conteúdo do e-mail é muito extenso. Envie arquivos pelo botão Anexar.",413);
  const input=action.parse(await request.json());
  const result=input.action==="create"?await createEmailDraft(member):input.action==="prepare"?await prepareEmailAttachment(member,input):input.action==="remove"?await removeEmailAttachment(member,input):await sendNewEmail(member,input);
  return NextResponse.json(result,{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){
  return NextResponse.json({error:error instanceof EmailComposeError?error.message:error instanceof z.ZodError?"Revise os campos do e-mail.":error instanceof Error&&/e-mail|destinat|anexo|arquivo|Formato|Formata|link|caracteres/.test(error.message)?error.message:"Não foi possível concluir o envio. Confira a conexão e tente novamente.",...(error instanceof EmailComposeError&&error.code?{code:error.code}:{})},{status:error instanceof EmailComposeError?error.status:error instanceof z.ZodError?400:500});
 }
}
