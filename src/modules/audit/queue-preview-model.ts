import type {AuditReadProgress} from "./batch-progress";
export type AuditQueueKind="ALL"|"AUDIT"|"SYNC"|"ATTENTION";
export type AuditQueueState="RUNNING"|"QUEUED"|"WAITING"|"ATTENTION";
export type AuditQueueItem={id:string;batchId:string;clientId:string;clientName:string;auditId:string|null;mode:"SINGLE"|"PORTFOLIO"|"WARM";automatic:boolean;periodStart:string;periodEnd:string;status:string;phase:string;state:AuditQueueState;progress:AuditReadProgress|null;segmentCount:number;segmentsDone:number;nextAttemptAt:string|null;lastError:string|null;updatedAt:string;batchStatus:string};
export type AuditQueueData={counts:{audits:number;syncs:number;running:number;queued:number;waiting:number;attention:number};items:AuditQueueItem[];total:number;page:number;pageSize:number;generatedAt:string};
