import {prisma} from "@/lib/prisma";
import {processScheduledBroadcasts} from "@/modules/whatsapp/broadcast-schedule-worker";
import {processDailyOperatorReports} from "@/modules/management/operator-report-delivery";
import {processDailyActivities} from "@/modules/meetings/daily-server";
import {processPasswordRecoveryQueue} from "@/modules/auth/password-recovery";
import {syncConnectedFathom} from "@/modules/meetings/fathom";
import {processWhatsAppSurveys} from "@/modules/whatsapp/surveys";
import {processQueuedMeetingReports} from "@/modules/meetings/reports";
import {processDirectorySync,scheduleConnectedDirectories} from "@/modules/whatsapp/directory";
import { syncCalendarEvents } from "@/modules/meetings/google-calendar";
import { createHmac, timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { runScheduledManagementSync } from "@/modules/management/sync";
import { pollGmailConnections } from "@/modules/atendimento/gmail/sync";
import { runNotionClientSync } from "@/modules/notion/client-sync";
import { processWhatsAppHistory, scheduleConnectedHistory } from "@/modules/whatsapp/history-sync";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(request: Request) {
  const integrationKey = process.env.INTEGRATION_TOKEN_ENCRYPTION_KEY || process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
  const secret = process.env.CRON_SECRET || (integrationKey ? createHmac("sha256", integrationKey).update("fortuno-management-sync-v1").digest("hex") : "");
  const expected = Buffer.from(`Bearer ${secret || ""}`), provided = Buffer.from(request.headers.get("authorization") || "");
  if (!secret || expected.length !== provided.length || !timingSafeEqual(expected, provided)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  after(async () => { await Promise.allSettled([
    prisma.$queryRaw`SELECT public.fortuno_close_ad_hoc_timers()`,
    processDailyActivities(),
    processScheduledBroadcasts(),
    processDailyOperatorReports(),
    processDailyOperatorReports(new Date(),"SERVICE"),
    processPasswordRecoveryQueue(),
    processWhatsAppSurveys(),
    processQueuedMeetingReports(),
    syncConnectedFathom(),
    (async () => { await runNotionClientSync().catch(() => undefined); await scheduleConnectedHistory().catch(() => undefined); await scheduleConnectedDirectories().catch(() => undefined); await Promise.allSettled([runScheduledManagementSync(), pollGmailConnections(), processWhatsAppHistory(), processDirectorySync(), syncCalendarEvents()]); })(),
  ]); });
  return NextResponse.json({ accepted: true }, { status: 202 });
}
