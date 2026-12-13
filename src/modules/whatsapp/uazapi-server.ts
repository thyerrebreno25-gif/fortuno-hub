import {openMediaStream,type RemoteMediaStream} from "./media-stream";
import {mentionedNumbers} from "./mentions";
import "server-only";
import { prisma } from "@/lib/prisma";
import { decryptIntegrationSecret } from "@/modules/purchase-invoices/server/crypto";
import { instanceState, object, text, uazapiRequest } from "./uazapi";
export async function whatsappConnection(organizationId: string) {
  return prisma.whatsAppConnection.findUnique({ where: { organizationId } });
}
export function connectionView(connection: Awaited<ReturnType<typeof whatsappConnection>>) {
  if (!connection) return { configured: false, status: "NOT_CONFIGURED", provider: "UAZAPI" };
  return { configured: true, provider: "UAZAPI", serverUrl: connection.serverUrl, instanceName: connection.instanceName, phone: connection.phone, profileName: connection.profileName, status: connection.expiresAt && connection.expiresAt < new Date() ? "EXPIRED" : connection.status, isTestServer: connection.serverUrl === "https://free.uazapi.com", expiresAt: connection.expiresAt, webhookReady: Boolean(connection.webhookConfiguredAt), lastWebhookAt: connection.lastWebhookAt, lastCheckedAt: connection.lastCheckedAt, lastError: connection.lastError };
}
export async function checkConnection(connection: NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>) {
  const state = instanceState(await uazapiRequest(connection.serverUrl, decryptIntegrationSecret(connection.tokenEncrypted), "/instance/status"));
  if (state.instanceId && state.instanceId !== connection.instanceId) throw new Error("A credencial passou a apontar para outra instância. Confira a configuração.");
  const updated = await prisma.whatsAppConnection.update({ where: { id: connection.id }, data: { status: state.status, phone: state.phone || connection.phone, profileName: state.profileName || connection.profileName, lastCheckedAt: new Date(), lastError: null, ...(state.status !== "CONNECTED" && !connection.lastDisconnectedAt ? { lastDisconnectedAt: connection.lastWebhookAt || new Date() } : {}) } });
  if (state.phone && connection.phone && state.phone !== connection.phone) {
    await prisma.whatsAppDirectoryEntry.updateMany({ where: { connectionId: connection.id, accountPhone: { not: state.phone } }, data: { active: false } });
    await prisma.whatsAppDirectorySync.updateMany({ where: { connectionId: connection.id, accountPhone: { not: state.phone }, status: { in: ["PENDING", "RUNNING", "FAILED"] } }, data: { status: "CANCELLED" } });
    await prisma.whatsAppHistorySync.updateMany({ where: { connectionId: connection.id, accountPhone: { not: state.phone }, status: { in: ["PENDING", "RUNNING", "IMPORTING", "FAILED"] } }, data: { status: "CANCELLED" } });
  }
  if (state.status === "CONNECTED") {
    try { const {scheduleDirectorySync} = await import("./directory"); await scheduleDirectorySync(updated); } catch { /* Retry via the regular scheduler. */ }
    try { const { scheduleHistorySync } = await import("./history-sync"); await scheduleHistorySync(updated, { reconnected: connection.status !== "CONNECTED" }); } catch { /* Keep connection status independent from history scheduling. */ }
  }
  return state;
}
export async function configureWebhook(connection: NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>) {
  const token = decryptIntegrationSecret(connection.tokenEncrypted);
  const url = "https://app.hubsuporte.shop/api/whatsapp/uazapi/webhook/" + connection.id;
  const asList = (body: unknown) => Array.isArray(body) ? body.map(object) : Array.isArray(object(body).webhooks) ? (object(body).webhooks as unknown[]).map(object) : object(body).url ? [object(body)] : [];
  const hooks = asList(await uazapiRequest(connection.serverUrl, token, "/webhook"));
  const own = hooks.find((hook) => hook.url === url);
  if (own && !own.id) throw new Error("A Uazapi não informou o identificador do webhook. Confira o painel da instância.");
  await uazapiRequest(connection.serverUrl, token, "/webhook", { ...(own ? { action: "update", id: own.id } : { action: "add" }), enabled: true, url, events: ["connection", "messages", "messages_update", "history", "call"], excludeMessages: [], addUrlEvents: false, addUrlTypesMessages: false });
  const confirmed = asList(await uazapiRequest(connection.serverUrl, token, "/webhook")).find((hook) => hook.url === url && hook.enabled === true && Array.isArray(hook.events) && ["messages", "messages_update", "connection", "history", "call"].every((name) => (hook.events as unknown[]).includes(name)));
  if (!confirmed) throw new Error("A configuração do recebimento não foi confirmada pela Uazapi.");
  await prisma.whatsAppConnection.update({ where: { id: connection.id }, data: { webhookId: text(confirmed.id, 200) || null, webhookConfiguredAt: new Date(), lastError: null } });
}
export async function sendUazapiText(input: { organizationId: string; to: string; body: string; accountRecipient?: string | null; instanceId?: string; replyToMessageId?: string | null;trackingId?:string;forward?:boolean }) {
  const connection = await whatsappConnection(input.organizationId);
  if (!connection || connection.status !== "CONNECTED" || !connection.webhookConfiguredAt || connection.expiresAt && connection.expiresAt < new Date()) throw new Error("Conecte o WhatsApp na aba Conexão Uazapi antes de enviar.");
  if (input.accountRecipient && input.accountRecipient !== `wa-account:${connection.id}:${connection.phone}`) throw new Error("O número conectado mudou. Abra a conversa na conta atual antes de enviar.");
  if (input.instanceId && input.instanceId !== connection.instanceId) throw new Error("A conversa pertence a outra instância. Aguarde uma mensagem recebida pela conexão atual.");
  const response = object(await uazapiRequest(connection.serverUrl, decryptIntegrationSecret(connection.tokenEncrypted), "/send/text", { number: input.to, text: input.body, ...(input.trackingId?{track_source:"FORTUNO_HUB",track_id:input.trackingId}:{}), mentions:mentionedNumbers(input.body,input.to),...(input.forward?{forward:true}:{}), ...(input.replyToMessageId ? { replyid: input.replyToMessageId } : {}) }));
  const id = text(response.messageid || text(response.id).split(":").at(-1), 250);
  if (!id||response.error||response.success===false) throw new Error("A Uazapi não confirmou o identificador da mensagem. Confira o WhatsApp antes de repetir.");
  return { messageId: "uazapi:" + (connection.phone || connection.instanceId) + ":" + id, instanceId: connection.instanceId, connectionId: connection.id, accountPhone: connection.phone };
}
type MediaFile = { body: Uint8Array; mimeType: string; size: number };
type MediaOrigin = {chatId:string;messageId:string};
export class WhatsAppMediaUnavailableError extends Error {
  readonly code="WHATSAPP_MEDIA_UNAVAILABLE";
  constructor(){super("O arquivo desta mensagem não está disponível na API do WhatsApp. Tente abri-lo no WhatsApp original; se também não abrir, solicite o reenvio.");}
}
const providerNotFound=(error:unknown)=>typeof error==="object"&&error!==null&&"status" in error&&error.status===404;
// A bounded warm-instance cache avoids downloading the same audio for each range request.
const mediaCache = new Map<string, { expires: number; file: MediaFile }>();
const mediaPending = new Map<string, Promise<MediaFile>>();
export async function downloadUazapiMedia(organizationId: string, externalId: string, origin?:MediaOrigin): Promise<MediaFile> {
  const connection = await whatsappConnection(organizationId);
  const [instance, ...parts] = externalId.replace(/^uazapi:/, "").split(":");
  if (!connection || connection.instanceId !== instance || !parts.length) throw new Error("Anexo de outra instância ou conexão indisponível.");
  const key = organizationId + ":" + connection.id + ":" + externalId;
  for (const [id, entry] of mediaCache) if (entry.expires < Date.now()) mediaCache.delete(id);
  const cached = mediaCache.get(key);
  if (cached) return cached.file;
  const pending = mediaPending.get(key);
  if (pending) return pending;
  const download = recoverMedia(connection, parts.join(":"),origin,fetchMedia);
  mediaPending.set(key, download);
  try {
    const file = await download;
    let bytes = [...mediaCache.values()].reduce((sum, entry) => sum + entry.file.size, 0);
    for (const [id, entry] of mediaCache) { if (bytes + file.size <= 40000000) break; bytes -= entry.file.size; mediaCache.delete(id); }
    mediaCache.set(key, { file, expires: Date.now() + 120000 });
    return file;
  } finally { mediaPending.delete(key); }
}
async function recoverMedia<T>(connection:NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>,id:string,origin:MediaOrigin|undefined,fetchFile:(connection:NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>,id:string)=>Promise<T>):Promise<T>{
  const attempted=new Set([id]);
  try{return await fetchFile(connection,id);}catch(error){
    if(!providerNotFound(error))throw error;
    // Only resolve the exact authorized message in the same connected account/chat.
    if(origin?.chatId&&origin.messageId){
      if(id!==origin.messageId&&id.split(":").at(-1)===origin.messageId){
        attempted.add(origin.messageId);
        try{return await fetchFile(connection,origin.messageId);}catch(shortError){if(!providerNotFound(shortError))throw shortError;}
      }
      try{
        const result=object(await uazapiRequest(connection.serverUrl,decryptIntegrationSecret(connection.tokenEncrypted),"/message/find",{id:origin.messageId,chatid:origin.chatId,limit:2},{timeoutMs:5000}));
        const matches=(Array.isArray(result.messages)?result.messages:[]).map(object).filter(message=>text(message.chatid)===origin.chatId&&(text(message.messageid)===origin.messageId||text(message.id).split(":").at(-1)===origin.messageId));
        if(matches.length===1){const canonicalId=text(matches[0].id,250);if(canonicalId&&!attempted.has(canonicalId))return await fetchFile(connection,canonicalId);}
      }catch(recoveryError){if(!providerNotFound(recoveryError))throw recoveryError;}
    }
    throw new WhatsAppMediaUnavailableError();
  }
}

export async function downloadUazapiMediaStream(organizationId:string,externalId:string,origin:MediaOrigin,signal:AbortSignal,expected?:{id:string;phone:string}):Promise<RemoteMediaStream>{
 const connection=await whatsappConnection(organizationId),[instance,...parts]=externalId.replace(/^uazapi:/,"").split(":");
 if(!connection||connection.instanceId!==instance||!parts.length||expected&&(connection.id!==expected.id||connection.phone!==expected.phone))throw Error("Anexo de outra instância ou conexão indisponível.");
 return recoverMedia(connection,parts.join(":"),origin,async(c,id)=>{
  const result=object(await uazapiRequest(c.serverUrl,decryptIntegrationSecret(c.tokenEncrypted),"/message/download",{id,return_link:true,return_base64:false,generate_mp3:false}));
  const url=text(result.fileURL,10000);if(!url)throw Error("A integração não confirmou o endereço do arquivo.");
  return openMediaStream(url,signal);
 });
}
async function fetchMedia(connection: NonNullable<Awaited<ReturnType<typeof whatsappConnection>>>, id: string): Promise<MediaFile> {
  const response = object(await uazapiRequest(connection.serverUrl, decryptIntegrationSecret(connection.tokenEncrypted), "/message/download", { id, return_base64: true, generate_mp3: false }));
  const data = text(response.base64Data, 35000000).replace(/^data:[^;]+;base64,/, "");
  if (!data || !/^[A-Za-z0-9+/=\s]+$/.test(data)) throw new Error("A Uazapi não disponibilizou o conteúdo do anexo. Arquivos grandes podem exigir download pelo WhatsApp.");
  const body = Buffer.from(data, "base64");
  if (body.length > 25000000) throw new Error("O anexo excede o limite de download do Hub.");
  return { body: new Uint8Array(body), mimeType: text(response.mimetype, 150), size: body.length };
}

export async function sendUazapiMedia(input:{organizationId:string;accountRecipient:string;to:string;type:"image"|"video"|"audio"|"document";file:string;name:string;mimeType:string;caption:string;trackingId:string;replyToMessageId?:string;forward?:boolean}){
  const connection=await whatsappConnection(input.organizationId);
  if(!connection||connection.status!=="CONNECTED"||!connection.webhookConfiguredAt||connection.expiresAt&&connection.expiresAt<new Date())throw new Error("Conecte o WhatsApp antes de enviar anexos.");
  if(input.accountRecipient!==`wa-account:${connection.id}:${connection.phone}`)throw new Error("O número conectado mudou. Abra a conversa na conta atual.");
  const response=object(await uazapiRequest(connection.serverUrl,decryptIntegrationSecret(connection.tokenEncrypted),"/send/media",{number:input.to,type:input.type,...(input.forward?{forward:true}:{}),file:input.file,text:input.caption,...(mentionedNumbers(input.caption,input.to)?{mentions:mentionedNumbers(input.caption,input.to)}:{}),docName:input.name,mimetype:input.mimeType,track_source:"FORTUNO_HUB",track_id:input.trackingId,...(input.replyToMessageId?{replyid:input.replyToMessageId}:{})}));
  const id=text(response.messageid||text(response.id).split(":").at(-1),250);
  if(!id||response.error||response.success===false)throw new Error("A Uazapi não confirmou o anexo. Confira o WhatsApp antes de repetir.");
  return {messageId:`uazapi:${connection.phone}:${id}`,instanceId:connection.instanceId,connectionId:connection.id,accountPhone:connection.phone,providerMessageId:id};
}
export async function sendUazapiReaction(input:{organizationId:string;accountRecipient:string;messageId:string;emoji:string}){
  const connection=await whatsappConnection(input.organizationId);
  if(!connection||connection.status!=="CONNECTED"||!connection.webhookConfiguredAt||connection.expiresAt&&connection.expiresAt<new Date())throw new Error("Conecte o WhatsApp antes de reagir.");
  if(input.accountRecipient!==`wa-account:${connection.id}:${connection.phone}`)throw new Error("O número conectado mudou. Abra a conversa na conta atual.");
  const response=object(await uazapiRequest(connection.serverUrl,decryptIntegrationSecret(connection.tokenEncrypted),"/message/react",{id:input.messageId,text:input.emoji}));
  if(response.success===false||response.error||!(response.success===true||response.messageid||response.id||object(response.reaction).status))throw new Error("A Uazapi não confirmou a reação. Confira a conversa antes de repetir.");
  return {connectionId:connection.id,accountPhone:connection.phone};
}

export async function changeUazapiMessage(input:{organizationId:string;accountRecipient:string;messageId:string;action:"edit"|"delete";body?:string}){
 const connection=await whatsappConnection(input.organizationId);
 if(!connection||connection.status!=="CONNECTED"||!connection.webhookConfiguredAt||connection.expiresAt&&connection.expiresAt<new Date())throw new Error("Conecte o WhatsApp antes de alterar mensagens.");
 if(input.accountRecipient!==`wa-account:${connection.id}:${connection.phone}`)throw new Error("O número conectado mudou. Atualize a conversa.");
 const result=object(await uazapiRequest(connection.serverUrl,decryptIntegrationSecret(connection.tokenEncrypted),`/message/${input.action}`,{id:input.messageId,...(input.action==="edit"?{text:input.body}:{})}));
 if(result.error||result.success===false||!(result.id||result.messageid||result.timestamp||result.success===true))throw new Error("A alteração não foi confirmada. Confira no WhatsApp antes de repetir.");
}
