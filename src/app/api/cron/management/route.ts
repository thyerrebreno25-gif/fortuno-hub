import {processWhatsAppMediaArchives} from "@/modules/whatsapp/media-archive";
import {scheduleAuditPreparation} from "@/modules/audit/server/preparation";
import {runAuditBatchWorker} from "@/modules/audit/server/batch-worker";
import {workerHeartbeatId} from "@/modules/integrations/health-server";
import {processObligationDiscovery} from "@/modules/obligations/history";
import {processObligationNotices} from "@/modules/obligations/notices";
import {prisma} from "@/lib/prisma";
import {processScheduledBroadcasts} from "@/modules/whatsapp/broadcast-schedule-worker";
import {processDailyTeamReports} from "@/modules/management/team-report-delivery";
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
import { runBackgroundMaintenance } from "@/modules/management/background-cadence";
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
  after(async () => {
    const started=new Date();
    await prisma.managementSyncState.upsert({where:{id:workerHeartbeatId},create:{id:workerHeartbeatId,origin:"integration-heartbeat",lastStartedAt:started},update:{lastStartedAt:started}}).catch(()=>undefined);
    const results=await Promise.allSettled([
    prisma.$queryRaw`SELECT public.fortuno_close_ad_hoc_timers()`,
    processScheduledBroadcasts(),
    processDailyOperatorReports(),
    processDailyOperatorReports(new Date(),"SERVICE"),
    processDailyTeamReports(),
    processPasswordRecoveryQueue(),
    processWhatsAppSurveys(),
    processQueuedMeetingReports(),
    // Incoming/outgoing messages, recovery and due deliveries keep their minute
    // cadence. Only support synchronization uses the shared five-minute gate.
    pollGmailConnections(),
    processWhatsAppHistory(),
    processWhatsAppMediaArchives(),
    (async()=>{await scheduleAuditPreparation();await runAuditBatchWorker();})(),
    runBackgroundMaintenance(async () => {
      const results = await Promise.allSettled([
        processDailyActivities(),
        processObligationNotices(),
        syncConnectedFathom(),
        runNotionClientSync(),
        scheduleConnectedHistory(),
        (async () => { await scheduleConnectedDirectories(); await processDirectorySync(); })(),
        (async()=>{await runScheduledManagementSync();await processObligationDiscovery();})(),
        syncCalendarEvents(),
      ]);
      if (results.some(result => result.status === "rejected")) {
        // Do not log provider payloads, customer data or tokens.
        console.error("Background support synchronization incomplete; retry scheduled.");
        throw new Error("SUPPORT_SYNC_INCOMPLETE");
      }
    }),
  ]);
    await prisma.managementSyncState.updateMany({where:{id:workerHeartbeatId,lastStartedAt:started},data:{lastFinishedAt:new Date(),lastError:results.some(r=>r.status==="rejected")?"Processos automáticos com falha no último ciclo.":null}}).catch(()=>undefined);
  });
  return NextResponse.json({ accepted: true }, { status: 202 });
}
