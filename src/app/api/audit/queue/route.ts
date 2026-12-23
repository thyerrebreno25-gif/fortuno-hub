import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getAuditMember,isAuditAdministrator} from "@/modules/audit/auth";
import {auditBatchClients,requireBatchPermission} from "@/modules/audit/server/batch-access";
import {auditBatchError,auditPrivateHeaders} from "@/modules/audit/server/batch-api";
import {auditItemProgress} from "@/modules/audit/batch-progress";
import {canonicalTeam,operationClientTeam} from "@/modules/operations/teams";
import type {AuditQueueData,AuditQueueKind} from "@/modules/audit/queue-preview-model";

// Read only: no worker, external provider or financial source is called here.
export async function GET(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember());
 const active=await prisma.organizationMember.findFirst({where:{id:member.id,userId:member.userId,organizationId:member.organizationId,active:true},select:{id:true}});
 if(!active)return NextResponse.json({error:"Acesso à organização inativo."},{status:403,headers:auditPrivateHeaders});
 const params=new URL(request.url).searchParams,kind=(params.get("kind")||"ALL") as AuditQueueKind,page=Number(params.get("page")||1),pageSize=6;
 if(!["ALL","AUDIT","SYNC","ATTENTION"].includes(kind)||!Number.isSafeInteger(page)||page<1||page>10000)return NextResponse.json({error:"Confira o filtro da fila."},{status:400,headers:auditPrivateHeaders});
 const team=params.get("team"),clients=await auditBatchClients(member),allowedIds=clients.map(c=>c.id),visibleIds=clients.filter(c=>!team||team==="ALL"||operationClientTeam(c)===canonicalTeam(team)).map(c=>c.id),administrator=isAuditAdministrator(member.role);
 const empty={counts:{audits:0,syncs:0,running:0,queued:0,waiting:0,attention:0},items:[],total:0,page,pageSize,generatedAt:new Date().toISOString()};
 if(!visibleIds.length)return NextResponse.json(empty,{headers:auditPrivateHeaders});
 const [row]=await prisma.$queryRaw<Array<{data:Pick<AuditQueueData,"counts"|"items"|"total">}>>`
 WITH queue AS (
  SELECT i.id,i."batchId",i."clientId",c.name AS "clientName",i."auditId",b.mode,
   (b.mode='WARM' AND b."requestKey" LIKE 'warm-%') AS automatic,b."periodStart",b."periodEnd",
   i.status,i.phase,i.progress,i."segmentCount",i."segmentsDone",i."nextAttemptAt",COALESCE(i."lastError",b."lastError") AS "lastError",i."updatedAt",b.status AS "batchStatus",
   CASE WHEN i.status='FAILED' OR b.status='PARTIAL' THEN 'ATTENTION'
    WHEN i.status='BUDGET_WAIT' OR b.status='PAUSED_BUDGET' OR i."nextAttemptAt">NOW() THEN 'WAITING'
    WHEN b.status='RUNNING' AND b."leaseId" IS NOT NULL AND b."leaseUntil">NOW() AND i.status IN ('READING','ANALYZING') THEN 'RUNNING'
    ELSE 'QUEUED' END AS state
  FROM "AuditBatchItem" i JOIN "AuditBatch" b ON b.id=i."batchId" JOIN "Client" c ON c.id=i."clientId"
  WHERE b."organizationId"=${member.organizationId} AND c."organizationId"=${member.organizationId}
   AND i."clientId"=ANY(${visibleIds}::text[]) AND b.status IN ('QUEUED','RUNNING','PAUSED_BUDGET','PARTIAL')
   AND i.status IN ('QUEUED','READING','ANALYZING','BUDGET_WAIT','FAILED')
   AND (${administrator} OR (b."reviewerId"=${member.userId} AND NOT EXISTS(SELECT 1 FROM "AuditBatchItem" other WHERE other."batchId"=b.id AND NOT(other."clientId"=ANY(${allowedIds}::text[])))))
 ), filtered AS (
  SELECT * FROM queue WHERE ${kind}='ALL' OR (${kind}='AUDIT' AND mode<>'WARM') OR (${kind}='SYNC' AND mode='WARM') OR (${kind}='ATTENTION' AND state IN ('WAITING','ATTENTION'))
 ), selected AS (
  SELECT * FROM filtered ORDER BY CASE state WHEN 'RUNNING' THEN 0 WHEN 'QUEUED' THEN 1 WHEN 'WAITING' THEN 2 ELSE 3 END,"updatedAt",id LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}
 ) SELECT jsonb_build_object('counts',(SELECT jsonb_build_object(
  'audits',COUNT(*) FILTER(WHERE mode<>'WARM'),'syncs',COUNT(*) FILTER(WHERE mode='WARM'),
  'running',COUNT(*) FILTER(WHERE state='RUNNING'),'queued',COUNT(*) FILTER(WHERE state='QUEUED'),
  'waiting',COUNT(*) FILTER(WHERE state='WAITING'),'attention',COUNT(*) FILTER(WHERE state='ATTENTION')) FROM queue),
  'items',COALESCE((SELECT jsonb_agg(to_jsonb(selected) ORDER BY CASE state WHEN 'RUNNING' THEN 0 WHEN 'QUEUED' THEN 1 WHEN 'WAITING' THEN 2 ELSE 3 END,"updatedAt",id) FROM selected),'[]'::jsonb),'total',(SELECT COUNT(*) FROM filtered)) AS data`;
 if(!row)return NextResponse.json(empty,{headers:auditPrivateHeaders});
 return NextResponse.json({...row.data,items:row.data.items.map(item=>({...item,progress:auditItemProgress(item)})),page,pageSize,generatedAt:new Date().toISOString()},{headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
