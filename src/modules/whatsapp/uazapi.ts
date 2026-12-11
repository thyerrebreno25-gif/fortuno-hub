import {messageCall, nativeCall, callLabel, type WhatsAppCall} from "./call-core";
import {normalizeMessageQuote} from "./quote-core";
import { createHash, timingSafeEqual } from "node:crypto";
export const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const text = (value: unknown, max = 20000) => typeof value === "string" ? value.slice(0, max) : "";
export function serverUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash || url.pathname !== "/" || !/^(?:[a-z0-9-]+\.)*uazapi\.(com|dev)$/i.test(url.hostname)) throw new Error("Use a URL HTTPS do servidor Uazapi, sem caminhos ou parâmetros.");
  return url.origin;
}
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export function tokenMatches(token: string, expectedHash: string) {
  const actual = Buffer.from(tokenHash(token), "hex"), expected = Buffer.from(expectedHash, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}
export function instanceState(body: unknown) {
  const root = object(body), instance = object(root.instance), state = object(root.status);
  const connected = state.connected === true || root.connected === true || instance.status === "connected";
  const raw = text(instance.status || root.status);
  const status = connected ? "CONNECTED" : raw === "connecting" ? "CONNECTING" : raw === "hibernated" ? "PAUSED" : "DISCONNECTED";
  const qr = text(instance.qrcode || root.qrcode, 2000000);
  const qrCode = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=\s]+$/.test(qr) ? qr : /^[A-Za-z0-9+/=\s]{80,}$/.test(qr) ? "data:image/png;base64," + qr : null;
  return { status, instanceId: text(instance.id), instanceName: text(instance.name, 200), phone: text(object(state.jid).user || instance.owner || root.owner, 80).split("@")[0].replace(/\D/g, ""), profileName: text(instance.profileName, 200), qrCode: connected ? null : qrCode, pairCode: connected ? null : text(instance.paircode || root.paircode, 30), created: text(instance.created, 100) };
}
export async function uazapiRequest(base: string, token: string, path: string, body?: unknown, options?:{timeoutMs?:number}) {
  const response = await fetch(serverUrl(base) + path, { method: body === undefined ? "GET" : "POST", headers: { token, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: "error", signal: AbortSignal.timeout(Math.max(1000,Math.min(20000,options?.timeoutMs||20000))), cache: "no-store" });
  if (!response.ok) throw Object.assign(new Error(response.status === 401 || response.status === 403 ? "A Uazapi recusou o token desta instância." : response.status === 404 ? path === "/message/download" ? "A Uazapi não encontrou o arquivo desta mensagem." : "A Uazapi não encontrou o recurso solicitado. Confira a conexão e o identificador." : "A Uazapi não concluiu a operação (HTTP " + response.status + ")."), { status: response.status });
  const result: unknown = await response.json();
  return result;
}
export function normalizeUazapiEvent(payload: unknown) {
  const root = object(payload), message = object(root.message), event = object(root.event), instance = object(root.instance), chat = object(root.chat);
  const kind = text(root.EventType, 50);
  if (kind === "call") return nativeCall(root);
  if (!["messages", "messages_update", "connection"].includes(kind)) return null;
  if (kind === "connection") return { kind: "connection" as const, eventId: text(root.event_id, 200), status: text(instance.status, 30) };
  if (kind === "messages_update") {
    const receipts = Array.isArray(event.Receipts) ? event.Receipts.map(object) : [];
    const states = [root.state, event.Type, ...receipts.map((item) => item.state)].map((value) => text(value).toLowerCase());
    const status = states.includes("deleted") || states.includes("revoked") ? "deleted" : states.includes("read") || states.includes("played") ? "read" : states.includes("delivered") ? "delivered" : states.includes("sent") ? "sent" : states.includes("failed") ? "failed" : "";
    return { kind: "messages_update" as const, ids: Array.isArray(event.MessageIDs) ? event.MessageIDs.filter((id): id is string => typeof id === "string").slice(0, 200) : [], status, timestamp: Number(event.Timestamp) || 0 };
  }
  let content = object(message.content);
  if (typeof message.content === "string") { try { content = object(JSON.parse(message.content)); } catch { /* Plain text content. */ } }
  const rawChatId = text(message.chatid || chat.wa_chatid || object(message.key).remoteJid,150);
  const chatId = /^(?:call|calllogmessage)$/i.test(text(message.messageType)) && !/^[0-9]+(?:-[0-9]+)?@(s\.whatsapp\.net|g\.us|lid)$/.test(rawChatId) ? text(object(message.callPeer).jid,150) : rawChatId, id = text(message.messageid || text(message.id).split(":").at(-1) || object(message.key).id, 200);
  if (!id || !/^[0-9]+(?:-[0-9]+)?@(s\.whatsapp\.net|g\.us|lid)$/.test(chatId)) return null;
  const flag = (value: unknown) => value === true || value === 1 || value === "true" || value === "1";
  const fromMe = flag(message.fromMe ?? message.from_me ?? object(message.key).fromMe) || flag(message.wasSentByApi);
  const mediaType = text(message.messageType, 80);
  const protocol=object(content.protocolMessage || (/protocol/i.test(mediaType)?content:null));
  // `edited` is the original WhatsApp ID, NOT a boolean. Edits (and HD media
  // replacements) have their own envelope ID and must never become new bubbles.
  const editTarget = text(message.edited,250).trim() || ((protocol.type===14||protocol.type==="MESSAGE_EDIT") ? text(object(protocol.key).id,250) : "");
  const editedContent = object(protocol.editedMessage);
  if(editTarget && Object.keys(editedContent).length) content=editedContent;
  if(text(message.status).toLowerCase()==="deleted" || /protocol/i.test(mediaType)&&(protocol.type===0||protocol.type==="REVOKE")){
    const target=text(object(protocol.key).id,200)||id;
    return {kind:"messages_update" as const,ids:[target],status:"deleted",timestamp:Number(message.messageTimestamp)||Date.now()};
  }

  if(/reaction/i.test(mediaType)||Object.keys(object(content.reactionMessage)).length>0){
    const reaction=object(content.reactionMessage),reactionKey=object(reaction.key),contentKey=object(content.key),envelopeKey=object(object(message.reaction).key);
    const targetId=text(reactionKey.id||reactionKey.ID||contentKey.id||contentKey.ID||envelopeKey.id||envelopeKey.ID||(typeof message.reaction==="string"?message.reaction:""),250).split(":").at(-1)||"";
    if(!targetId)return null;
    return {kind:"reaction" as const,id,chatId,fromMe,sender:text(message.sender||object(message.key).participant,150),senderName:text(message.senderName||message.pushName,250),targetId,emoji:text(reaction.text??content.text??message.text,24),timestamp:Number(message.messageTimestamp)||Date.now()};
  }
  const call = messageCall(message, content);
  const media = !call && /image|document|audio|video|sticker/i.test(mediaType);
  const result = { kind: "messages" as const, id, apiId: text(message.id || id, 250), chatId, group: chatId.endsWith("@g.us"), fromMe, wasSentByApi: flag(message.wasSentByApi),
    senderName: text(message.senderName, 250), chatName: text(chat.name || (call ? object(message.callPeer).name : ""), 250), sender: text(message.sender, 150),
    body: call ? callLabel(call, fromMe) : text((editTarget ? content.conversation || object(content.extendedTextMessage).text : "") || message.text || content.caption || content.text || content.conversation || (!media && typeof message.content === "string" ? message.content : "")) || (media ? "[" + mediaType + "]" : "[Mensagem sem texto]"), timestamp: Number(message.messageTimestamp) || Date.now(),
    ...(call ? {call} : {}),
    ...(editTarget ? {edit:{targetId:editTarget.split(":").at(-1)!,timestamp:Number(protocol.timestampMs)||Number(message.messageTimestamp)||Date.now()}} : {}),
    quote:normalizeMessageQuote(message,content),
    trackingId:text(message.track_id||object(message.sendPayload).track_id,200)||undefined, providerStatus:text(message.status,30).toLowerCase()||undefined,
    media: media ? { id: text(message.id || id, 250), name: text(content.fileName || content.filename, 250) || mediaType, mimeType: text(content.mimetype || content.mimeType, 150) || null } : null,
  };
  return result as Omit<typeof result,"quote"|"trackingId"|"providerStatus"> & {trackingId?:string;providerStatus?:string;quote?:typeof result.quote;historical?:boolean;call?:WhatsAppCall};
}
export function normalizeUazapiHistory(payload: unknown, names: Record<string, string> = {}) {
  const root = object(payload);
  if (root.EventType !== "history" || root.event !== "messages" || !Array.isArray(root.messages)) return [];
  return root.messages.slice(0, 1000).flatMap((message) => {
    if (!(Number(object(message).messageTimestamp) > 0)) return [];
    const normalized = normalizeUazapiEvent({ EventType: "messages", message, chat: { name: names[text(object(message).chatid)] || "" } });
    return normalized?.kind === "messages" ? [{ ...normalized, historical: true }] : [];
  });
}
