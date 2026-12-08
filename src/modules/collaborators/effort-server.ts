import 'server-only';
import {Prisma} from '@/generated/prisma/client';
import {prisma} from '@/lib/prisma';
import type {EffortReference} from './effort';

export async function effortReferences(organizationId:string,userIds:string[],end:Date){
 if(!userIds.length)return [];
 const start=new Date(+end-90*86400000);
 const rows=await prisma.$queryRaw<EffortReference[]>(Prisma.sql`
  WITH measured AS (
   SELECT a.id,a."clientId",a."processId",a.department::text AS department,
          SUM(GREATEST(COALESCE(t.seconds,0),0))::float8 AS seconds
   FROM "OperationActivity" a JOIN "OperationTimeEntry" t ON t."activityId"=a.id
   WHERE a."organizationId"=${organizationId} AND a."deletedAt" IS NULL
     AND a."responsibleId" IN (${Prisma.join(userIds)}) AND a.status='COMPLETED'
     AND a."completedAt">=${start} AND a."completedAt"<${end}
     AND t."endedAt" IS NOT NULL AND t."endedAt"<=${end}
   GROUP BY a.id HAVING SUM(GREATEST(COALESCE(t.seconds,0),0))>0
  )
  SELECT "clientId","processId",department,COUNT(*)::int AS samples,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds)::float8 AS "medianSeconds"
  FROM measured
  GROUP BY GROUPING SETS (("clientId","processId",department),("processId",department))
  LIMIT 20001`);
 if(rows.length>20000)throw new Error('Carteira extensa para calcular as referências completas.');
 return rows;
}
