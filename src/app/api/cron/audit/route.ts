import {after,NextResponse} from "next/server";
import {createHmac,timingSafeEqual} from "node:crypto";
import {runAuditBatchWorker} from "@/modules/audit/server/batch-worker";
export const runtime="nodejs";
export const maxDuration=300;
/** Dedicated execution window: messaging/report workers cannot consume this budget. */
export async function POST(request:Request){
 const key=process.env.INTEGRATION_TOKEN_ENCRYPTION_KEY||process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
 const secret=process.env.CRON_SECRET||(key?createHmac("sha256",key).update("fortuno-management-sync-v1").digest("hex"):"");
 const expected=Buffer.from("Bearer "+secret),provided=Buffer.from(request.headers.get("authorization")||"");
 if(!secret||expected.length!==provided.length||!timingSafeEqual(expected,provided))return NextResponse.json({error:"Não autorizado."},{status:401});
 after(async()=>{const result=await runAuditBatchWorker();if(result.error)console.error("Audit queue: processing interrupted; completed stages preserved.");});
 return NextResponse.json({accepted:true},{status:202});
}
