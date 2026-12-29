import "dotenv/config";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { databaseSetupTransaction } from "./database-setup-retry.mjs";
import { setupManagementSchedule } from "./setup-management-schedule.mjs";
const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!connectionString) {
  if (process.env.VERCEL) throw new Error("Configure the database before deploying management.");
  console.log("Management: local database setup skipped.");
} else {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15000, statement_timeout: 30000 });
  try {
    await client.connect();
    await databaseSetupTransaction(client, async () => {
    await client.query("SET LOCAL lock_timeout = '20s'");
    // Shared tables are touched by multiple setup modules and Vercel projects.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('fortuno-schema-setup-global-v1'))");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('fortuno-management-v1'))");
    await client.query(await readFile(new URL("../prisma/migrations/20261027000000_management/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261027010000_management_sync/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261028000000_document_import_reviews/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261028010000_investment_delivery/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261028020000_investment_financial/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261028030000_uazapi_connection/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261029000000_whatsapp_history/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261029010000_whatsapp_merge/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261029020000_contract_delivery/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261029030000_contract_buyer/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261030000000_client_ca_categories/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261030010000_whatsapp_read_state/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261103000000_meeting_trash/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261104000000_whatsapp_directory/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261104010000_meeting_reports/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261104020000_meeting_fathom/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261104030000_profile_photos/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261106000000_whatsapp_workspace/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261106010000_whatsapp_surveys/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261111000000_whatsapp_payments/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261111010000_hub_usage/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261112000000_whatsapp_departments/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261112010000_whatsapp_resolution/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261113000000_message_arrival_index/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261113010000_meeting_recurrence/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261113020000_password_recovery_delivery/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261116000000_independent_routines/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261117000000_daily_activities/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261124010000_payment_alert_cleanup/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261124020000_daily_operator_reports/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261125000000_operator_report_pdf_chat/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261125010000_operator_report_manual/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261126010000_routine_controls_broadcast_service_report/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261126020000_whatsapp_broadcast_schedule/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261217000000_broadcast_image/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261126030000_executive_report_views/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261201000000_member_activation/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261203000000_release_receipts/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261203010000_ad_hoc_time/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261204000000_email_triage/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261204010000_email_read_state/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261204020000_email_spam_rules/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261204030000_email_history_cancel/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261208120000_operational_day_modules/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261208175000_obligations_tracking_start/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261211160000_team_reports/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261211170000_whatsapp_media_archive/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261213220000_email_compose/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261214103000_ai_provider_usage/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261214120000_ai_complimentary_budget/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261214122500_ai_model_catalog/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261214170000_ai_channel_artifacts/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261221000000_audit_batches/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261221150000_audit_always_ai/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261222000000_audit_batch_progress/migration.sql", import.meta.url), "utf8"));
    const controls=await client.query(`SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='HubAIProvider' AND column_name='disabledFeatures'`);
    if(!controls.rowCount)await client.query(await readFile(new URL("../prisma/migrations/20261222010000_ai_daily_token_cap/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261222100000_audit_exact_statement/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261222123000_ai_feature_controls/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261222140000_ca_request_throttle/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261222143000_claude_provider/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261222153000_ca_queue_cooldown/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261229000000_conta_azul_mcp_usage/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../prisma/migrations/20261229010000_audit_mcp_checkpoint/migration.sql", import.meta.url), "utf8"));
    });
    console.log("Management storage ready.");
    try { await setupManagementSchedule(client); }
    catch (error) { console.error("Management schedule setup failed:", error.code || "unknown"); }
  } catch (error) {
    console.error("Management database setup failed:", error.code || "unknown");
    process.exitCode = 1;
  } finally { await client.end(); }
}
