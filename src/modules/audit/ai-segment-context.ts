import type {PilotReading} from "./server/pilot-reading";
import type {PilotSourceRow} from "./pilot-model";
import type {AuditFindingDraft} from "./types";
import {closingPendingFrom} from "./closing-pending";
/** Never repeat the full ledger, tool trace or director context in every AI request. */
export function auditSegmentContext(reading:PilotReading,rows:PilotSourceRow[]){
 const full=reading.analysisContext&&typeof reading.analysisContext==="object"?reading.analysisContext as Record<string,unknown>:{},refs=new Set(rows.map(r=>r.ref)),pending=closingPendingFrom(full);
 const candidates=Array.isArray(full.directorCandidates)?full.directorCandidates as AuditFindingDraft[]:[];
 return {source:"CONTA_AZUL_MOVEMENTS",transport:full.transport||"API",criteriaVersion:3,accountBalances:full.accountBalances,closingPending:pending?{date:pending.date,payable:pending.payable,receivable:pending.receivable,unconfirmed:pending.unconfirmed}:null,directorCandidates:candidates.filter(f=>f.evidence.some(e=>refs.has(e.label))).slice(0,12),taxReview:full.taxReview&&typeof full.taxReview==="object"?{expected:(full.taxReview as {expected?:number}).expected,documentsMissing:(full.taxReview as {documentsMissing?:number}).documentsMissing,...(rows[0]?.ref===reading.rows[0]?.ref?{checks:(full.taxReview as {findings?:unknown}).findings,coverage:(full.taxReview as {coverage?:string}).coverage}:{})}:null};
}
