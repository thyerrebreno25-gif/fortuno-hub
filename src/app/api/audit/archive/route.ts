import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {getAuditMember,isAuditAdministrator} from "@/modules/audit/auth";
import {auditBatchClients,requireBatchPermission} from "@/modules/audit/server/batch-access";
import {auditBatchError,auditPrivateHeaders} from "@/modules/audit/server/batch-api";
const kinds=new Set(["AUDIT_BEFORE_MCP","AUDIT_MCP_PILOT","AUDIT_MCP_BALANCES","AUDIT_MCP_COMPARE","AUDIT_MCP_REVIEW"]);
export async function GET(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember()),url=new URL(request.url),kind=url.searchParams.get("kind"),sourceId=url.searchParams.get("sourceId");
 const ids=isAuditAdministrator(member.role)?null:(await auditBatchClients(member)).map(c=>c.id),scope=Prisma.sql`a."organizationId"=${member.organizationId} AND a.kind<>'CONTROL' ${ids?Prisma.sql`AND a."clientId"=ANY(${ids}::text[])`:Prisma.empty}`;
 if(kind||sourceId){if(!kind||!kinds.has(kind)||!sourceId||sourceId.length>150)return Response.json({error:"Referência inválida."},{status:400,headers:auditPrivateHeaders});
  const [row]=await prisma.$queryRaw<Array<{payload:unknown;savedAt:Date}>>(Prisma.sql`SELECT payload,"savedAt" FROM "AuditEvidenceArchive" a WHERE ${scope} AND a.kind=${kind} AND a."sourceId"=${sourceId}`);
  if(!row)return Response.json({error:"Evidência não encontrada."},{status:404,headers:auditPrivateHeaders});
  return Response.json({savedAt:row.savedAt,kind,sourceId,evidence:row.payload},{headers:{...auditPrivateHeaders,"Content-Disposition":'attachment; filename="auditoria-evidencias-preservadas.json"'}});
 }
 const page=Math.max(1,Math.trunc(Number(url.searchParams.get("page"))||1));
 const [rows,total]=await Promise.all([
  prisma.$queryRaw<Array<{kind:string;sourceId:string;savedAt:Date;clientName:string|null;status:string|null;from:string|null;to:string|null}>>(Prisma.sql`SELECT a.kind,a."sourceId",a."savedAt",COALESCE(c.name,a.payload->'client'->>'name') AS "clientName",a.payload->'audit'->>'status' AS status,COALESCE(a.payload->'audit'->>'periodStart',a.payload->'reading'->>'start') AS "from",COALESCE(a.payload->'audit'->>'periodEnd',a.payload->'reading'->>'end') AS "to" FROM "AuditEvidenceArchive" a LEFT JOIN "Client" c ON c.id=a."clientId" AND c."organizationId"=a."organizationId" WHERE ${scope} ORDER BY a."savedAt" DESC,a.kind,a."sourceId" LIMIT 30 OFFSET ${(page-1)*30}`),
  prisma.$queryRaw<Array<{count:number}>>(Prisma.sql`SELECT COUNT(*)::int AS count FROM "AuditEvidenceArchive" a WHERE ${scope}`)
 ]);return Response.json({rows,page,total:total[0]?.count||0},{headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
