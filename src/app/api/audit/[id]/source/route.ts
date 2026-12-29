import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {getAuditMember,isAuditAdministrator} from "@/modules/audit/auth";
import {requireBatchPermission} from "@/modules/audit/server/batch-access";
import {auditBatchError,auditPrivateHeaders} from "@/modules/audit/server/batch-api";
export async function GET(request:Request,context:{params:Promise<{id:string}>}){try{
 const member=await requireBatchPermission(await getAuditMember()),{id}=await context.params;
 const audit=await prisma.audit.findFirst({where:{id,organizationId:member.organizationId,...(!isAuditAdministrator(member.role)?{supervisorId:member.userId}:{})},select:{id:true,clientId:true,periodStart:true,periodEnd:true}});
 if(!audit)return Response.json({error:"Auditoria não encontrada."},{status:404,headers:auditPrivateHeaders});
 const url=new URL(request.url),page=Math.min(100000,Math.max(1,Math.trunc(Number(url.searchParams.get("page"))||1))),history=url.searchParams.get("scope")==="history",start=audit.periodStart?.toISOString().slice(0,10)||"",end=audit.periodEnd?.toISOString().slice(0,10)||"";
 const [result]=await prisma.$queryRaw<Array<{total:number;rows:Array<Record<string,unknown>>;readAt:string|null}>>(Prisma.sql`WITH base AS (SELECT i.reading FROM "AuditBatchItem" i JOIN "AuditBatch" b ON b.id=i."batchId" WHERE b."organizationId"=${member.organizationId} AND i."auditId"=${id} AND i."clientId"=${audit.clientId} AND jsonb_typeof(i.reading->'documentEntries')='array' ORDER BY i."updatedAt" DESC LIMIT 1), entries AS (SELECT value,ordinality FROM base,jsonb_array_elements(base.reading->'documentEntries') WITH ORDINALITY WHERE ${history?Prisma.sql`value->>'date'<${start}`:Prisma.sql`value->>'date'>=${start} AND value->>'date'<=${end}`}) SELECT (SELECT COUNT(*)::int FROM entries) AS total,COALESCE((SELECT jsonb_agg(value ORDER BY ordinality) FROM (SELECT * FROM entries ORDER BY ordinality LIMIT 30 OFFSET ${(page-1)*30}) p),'[]'::jsonb) AS rows,(SELECT reading->>'readAt' FROM base) AS "readAt"`);
 return Response.json({rows:result?.rows||[],total:result?.total||0,readAt:result?.readAt||null,page},{headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
