import {after,NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getAuditMember} from "@/modules/audit/auth";
import {auditBatchClients,requireBatchPermission} from "@/modules/audit/server/batch-access";
import {createAuditBatch} from "@/modules/audit/server/batch-store";
import {runAuditBatchWorker} from "@/modules/audit/server/batch-worker";
import {dailySourceIdentity,DAILY_COLLECTION_KIND,type DailyCollection} from "@/modules/audit/server/daily-collection";
export const maxDuration=300;
export async function GET(){
 const member=await getAuditMember();try{await requireBatchPermission(member);}catch{return NextResponse.json({error:"Sem acesso à coleta."},{status:403});}if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const clients=await auditBatchClients(member),ids=clients.map(c=>c.id);
 const snapshots=await prisma.$queryRaw<Array<{result:Omit<DailyCollection,"reading">}>>`SELECT result-'reading' AS result FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind=${DAILY_COLLECTION_KIND} AND status='READY' AND "expiresAt">NOW() AND result->>'clientId'=ANY(${ids}::text[])`;
 const active=await prisma.$queryRaw<Array<{clientId:string;status:string;lastError:string|null;progress:unknown}>>`SELECT DISTINCT ON(i."clientId") i."clientId",i.status,i."lastError",i.progress FROM "AuditBatchItem" i JOIN "AuditBatch" b ON b.id=i."batchId" WHERE b."organizationId"=${member.organizationId} AND b.mode='WARM' AND i."clientId"=ANY(${ids}::text[]) ORDER BY i."clientId",b."createdAt" DESC`;
 const byClient=new Map(snapshots.map(s=>[s.result.clientId,s.result]));
 return NextResponse.json({clients:clients.map(c=>{const saved=byClient.get(c.id),s=saved?.sourceIdentity===dailySourceIdentity(c.contaAzulConnection)?saved:null,job=active.find(a=>a.clientId===c.id);return {id:c.id,name:c.name,connected:!!c.contaAzulConnection?.active&&c.contaAzulConnection.status==="CONNECTED",readAt:s?.readAt||null,start:s?.start||null,end:s?.end||null,pending:s?.titles.filter(t=>t.status==="OPEN").length||0,unconfirmed:s?.titles.filter(t=>t.status==="UNCONFIRMED").length||0,settled:s?.titles.filter(t=>t.status==="SETTLED"&&Date.parse(t.changedAt)>Date.now()-5*86400000).length||0,status:job?.status==="READY_REVIEW"&&!s?null:job?.status||null,error:job?.lastError||null};}),windowDays:5},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(request:Request){
 const member=await getAuditMember();try{await requireBatchPermission(member,"create");}catch{return NextResponse.json({error:"Sem acesso à sincronização."},{status:403});}if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const body=await request.json().catch(()=>null),clientId=typeof body?.clientId==="string"?body.clientId:"";
 if(!(await auditBatchClients(member)).some(c=>c.id===clientId&&c.contaAzulConnection?.active&&c.contaAzulConnection.status==="CONNECTED"))return NextResponse.json({error:"Selecione um cliente conectado da sua carteira."},{status:400});
 const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"}),day=new Date(today+"T12:00:00Z"),start=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()-1,1,12)).toISOString().slice(0,10);
 const batch=await createAuditBatch(member,{periodStart:start,periodEnd:today,historyMonths:6,requestKey:`manual-ca-${clientId}-${Math.floor(Date.now()/60000)}`},{mode:"WARM",clientId});
 after(async()=>{await runAuditBatchWorker({batchId:batch.id,organizationId:member.organizationId});});
 return NextResponse.json({queued:true,id:batch.id},{status:202});
}
