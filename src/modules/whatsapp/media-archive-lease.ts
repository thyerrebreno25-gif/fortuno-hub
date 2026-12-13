
import "server-only";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
/** One bounded batch across webhooks and cron: copies never overwhelm message handling. */
export async function runMediaArchiveBatch(work:()=>Promise<void>,now=new Date()){
 const id="whatsapp-media-archive-worker",until=new Date(+now+120000);
 const rows=await prisma.$queryRaw<Array<{id:string}>>(Prisma.sql`INSERT INTO "ManagementSyncState" (id,origin,"lastStartedAt","leaseUntil")
 VALUES (${id},'whatsapp-media-archive',${now},${until})
 ON CONFLICT(id) DO UPDATE SET "lastStartedAt"=EXCLUDED."lastStartedAt","leaseUntil"=EXCLUDED."leaseUntil"
 WHERE "ManagementSyncState"."leaseUntil" IS NULL OR "ManagementSyncState"."leaseUntil"<=${now}
 RETURNING id`);
 if(!rows.length)return;
 try{await work();}
 finally{await prisma.$executeRaw(Prisma.sql`UPDATE "ManagementSyncState" SET "leaseUntil"=NULL,"lastFinishedAt"=CURRENT_TIMESTAMP WHERE id=${id} AND "lastStartedAt"=${now} AND "leaseUntil"=${until}`);}
}
