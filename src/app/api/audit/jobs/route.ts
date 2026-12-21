import {startAuditJob,auditJobStatus} from "@/modules/audit/server/job-api";
export const maxDuration=300;
export const POST=startAuditJob;
export const GET=auditJobStatus;
