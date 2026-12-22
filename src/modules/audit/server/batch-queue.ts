import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {lockAuditOrganization} from "./epoch";
import type {BatchRow} from "../batch-model";

/** Recover abandoned leases under the same organization fence as every write. */
export async function claimAuditBatch(options:{batchId?:string;organizationId?:string}={}){
 const [candidate]=await prisma.$queryRaw<Array<{organizationId:string}>>`SELECT b."organizationId" FROM "AuditBatch" b
 WHERE b.status IN ('QUEUED','RUNNING')
 AND (${options.batchId||null}::text IS NULL OR b.id=${options.batchId||null})
 AND (${options.organizationId||null}::text IS NULL OR b."organizationId"=${options.organizationId||null})
 AND NOT EXISTS(SELECT 1 FROM "AuditBatch" live WHERE live."organizationId"=b."organizationId" AND live.status='RUNNING' AND live."leaseId" IS NOT NULL AND live."leaseUntil">NOW())
 ORDER BY CASE WHEN EXISTS(SELECT 1 FROM "AuditBatchItem" i WHERE i."batchId"=b.id AND i.status IN ('QUEUED','READING','ANALYZING') AND (i."nextAttemptAt" IS NULL OR i."nextAttemptAt"<=NOW())) THEN 0 ELSE 1 END,CASE WHEN b.mode='WARM' THEN 1 ELSE 0 END,b."createdAt" LIMIT 1`;
 if(!candidate)return null;
 return prisma.$transaction(async tx=>{
  await lockAuditOrganization(tx,candidate.organizationId);
  // A different worker may have won while we waited for the organization lock.
  const [live]=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM "AuditBatch" WHERE "organizationId"=${candidate.organizationId} AND status='RUNNING' AND "leaseId" IS NOT NULL AND "leaseUntil">NOW() LIMIT 1`;
  if(live)return null;
  const [reset]=await tx.$queryRaw<Array<{generation:number}>>`SELECT generation FROM "AuditResetState" WHERE "organizationId"=${candidate.organizationId} AND "preparingUntil">NOW()`;
  if(reset)return null;
  // In particular, an abandoned hidden WARM job must not block a manual batch.
  // Keep its items and completed segments; only release the expired execution.
  await tx.$executeRaw`UPDATE "AuditBatch" SET status='QUEUED',"leaseId"=NULL,"leaseUntil"=NULL,"updatedAt"=NOW() WHERE "organizationId"=${candidate.organizationId} AND status='RUNNING' AND ("leaseId" IS NULL OR "leaseUntil" IS NULL OR "leaseUntil"<=NOW())`;
  const [batch]=await tx.$queryRaw<BatchRow[]>`UPDATE "AuditBatch" SET "leaseId"=${randomUUID()},"leaseUntil"=NOW()+INTERVAL '5 minutes',status='RUNNING',"updatedAt"=NOW() WHERE id=(SELECT b.id FROM "AuditBatch" b WHERE b."organizationId"=${candidate.organizationId} AND b.status='QUEUED' AND (${options.batchId||null}::text IS NULL OR b.id=${options.batchId||null}) ORDER BY CASE WHEN EXISTS(SELECT 1 FROM "AuditBatchItem" i WHERE i."batchId"=b.id AND i.status IN ('QUEUED','READING','ANALYZING') AND (i."nextAttemptAt" IS NULL OR i."nextAttemptAt"<=NOW())) THEN 0 ELSE 1 END,CASE WHEN b.mode='WARM' THEN 1 ELSE 0 END,b."createdAt" LIMIT 1) RETURNING *`;
  return batch||null;
 },{timeout:20000});
}
