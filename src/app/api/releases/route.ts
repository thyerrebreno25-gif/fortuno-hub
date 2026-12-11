import {personalDailySummary} from "@/modules/releases/personal-summary-server";
import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getAccountMember} from "@/modules/account/server/account-auth";
import {dailyReleaseWindow,releasesBetween,releaseHistory} from "@/modules/releases/model";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request){
 const member=await getAccountMember();if(!member||member.role==="CLIENT")return NextResponse.json({error:"Sem permissão."},{status:403});
 const now=new Date();
 if(new URL(request.url).searchParams.get("history")==="1")return NextResponse.json({releases:releaseHistory.filter(entry=>new Date(entry.publishedAt)<=now).slice().reverse()},{headers});
 const day=dailyReleaseWindow(now).day;
 const [receipt]=await prisma.$queryRaw<Array<{openedAt:Date;acknowledgedAt:Date|null}>>`INSERT INTO "HubReleaseReceipt" ("organizationId","userId",day,"openedAt")
  VALUES (${member.organizationId},${member.userId},${day},${now})
  ON CONFLICT ("organizationId","userId",day) DO UPDATE SET day=EXCLUDED.day RETURNING "openedAt","acknowledgedAt"`;
 const window=dailyReleaseWindow(receipt.openedAt);
 let personal=null;
 if(!receipt.acknowledgedAt){try{personal=await personalDailySummary(member.organizationId,member.userId,window.day,"",now);}catch{/* Release notes still open if personal indicators temporarily fail. */}}
 return NextResponse.json({personal,scope:`${member.organizationId}:${member.userId}`,acknowledged:Boolean(receipt.acknowledgedAt),...window,releases:releasesBetween(window.from,window.to)},{headers});
}
export async function POST(request:Request){
 const member=await getAccountMember();if(!member||member.role==="CLIENT")return NextResponse.json({error:"Sem permissão."},{status:403});
 const body=await request.json().catch(()=>null);
 if(typeof body?.day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(body.day))return NextResponse.json({error:"Aviso inválido."},{status:400});
 const changed=await prisma.$executeRaw`UPDATE "HubReleaseReceipt" SET "acknowledgedAt"=COALESCE("acknowledgedAt",CURRENT_TIMESTAMP)
  WHERE "organizationId"=${member.organizationId} AND "userId"=${member.userId} AND day=${body.day}`;
 return changed?NextResponse.json({ok:true},{headers}):NextResponse.json({error:"Abra o aviso antes de fechar."},{status:409});
}
