import {createHmac,timingSafeEqual} from "node:crypto";
import {after,NextResponse} from "next/server";
import {processIntegrationMonitoring} from "@/modules/integrations/health-monitor";
export const maxDuration=120;
export async function POST(request:Request){
 const integrationKey=process.env.INTEGRATION_TOKEN_ENCRYPTION_KEY||process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
 const secret=process.env.CRON_SECRET||(integrationKey?createHmac("sha256",integrationKey).update("fortuno-management-sync-v1").digest("hex"):"");
 const expected=Buffer.from("Bearer "+secret),actual=Buffer.from(request.headers.get("authorization")||"");
 if(!secret||expected.length!==actual.length||!timingSafeEqual(expected,actual))return NextResponse.json({error:"Não autorizado."},{status:401});
 after(async()=>{try{await processIntegrationMonitoring();}catch{console.error("Integration monitoring incomplete; retry on next cycle.");}});
 return NextResponse.json({accepted:true},{status:202});
}
