import {publishWhatsAppChange} from "@/modules/whatsapp/realtime-server";
import {processWhatsAppMediaArchives} from "@/modules/whatsapp/media-archive";
import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeUazapiEvent, normalizeUazapiHistory, object, text, tokenMatches } from "@/modules/whatsapp/uazapi";
import { checkConnection, whatsappConnection } from "@/modules/whatsapp/uazapi-server";
import { enqueueUazapiEvent, enqueueUazapiHistory, drainUazapiInbox } from "@/modules/whatsapp/uazapi-events";
export const maxDuration = 120;
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (Number(request.headers.get("content-length")) > 4000000) return new NextResponse(null, { status: 413 });
  const raw = await request.text();
  if (raw.length > 4000000) return new NextResponse(null, { status: 413 });
  let payload;
  try { payload = object(JSON.parse(raw)); } catch { return new NextResponse(null, { status: 400 }); }
  const { id } = await context.params;
  let connection = await prisma.whatsAppConnection.findUnique({ where: { id } });
  if (!connection || !tokenMatches(text(payload.token, 1000), connection.tokenHash)) return new NextResponse(null, { status: 401 });
  const owner = text(payload.owner || object(payload.instance).owner, 80).split("@")[0].replace(/\D/g, "");
  if (owner && owner !== connection.phone) {
    await checkConnection(connection);
    connection = await whatsappConnection(connection.organizationId);
    if (!connection || connection.phone !== owner) return NextResponse.json({ ok: true, ignored: true });
  }
  const event = normalizeUazapiEvent(payload);
  if (event) await enqueueUazapiEvent(connection, event);
  const history = normalizeUazapiHistory(payload);
  if (history.length) await enqueueUazapiHistory(connection, history);
  await prisma.whatsAppConnection.update({ where: { id }, data: { lastWebhookAt: new Date() } });
  after(async () => { try{await drainUazapiInbox(id);await publishWhatsAppChange(connection!.organizationId);}finally{await processWhatsAppMediaArchives(id,{budgetMs:85000,maxFiles:8});} });
  return NextResponse.json({ ok: true });
}
