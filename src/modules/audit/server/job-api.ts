import {randomUUID} from "node:crypto";
import {after,NextResponse} from "next/server";
import {getAuditMember} from "../auth";
import {requireBatchPermission,auditBatchClients,getAccessibleBatch} from "./batch-access";
import {createAuditBatch} from "./batch-store";
import {auditProgramming} from "./programming";
import {runAuditBatchWorker} from "./batch-worker";
import {auditBatchError,auditPrivateHeaders} from "./batch-api";
import {prisma} from "@/lib/prisma";
import {closingBalanceCoverage} from "../balance-coverage";
import type {AuditAccountBalance} from "../transitory-accounts";
import {auditItemProgress,type AuditReadProgress} from "../batch-progress";
export async function startAuditJob(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember(),"create"),body=await request.json();
 if(typeof body.clientId!=="string"||!(await auditBatchClients(member)).some(c=>c.id===body.clientId))throw Object.assign(Error("Cliente não disponível na sua carteira."),{status:404});
 const variationPercent=Number(body.variationPercent??25);if(!Number.isFinite(variationPercent)||variationPercent<1||variationPercent>100)throw Object.assign(Error("Use variação de 1% a 100%."),{status:400});
 const programming=await auditProgramming(member.organizationId,body.clientId,body.activityId);
 const batch=await createAuditBatch(member,{...body,requestKey:typeof body.requestKey==="string"?body.requestKey:randomUUID()},{clientId:body.clientId,mode:body.synchronize===true?"WARM":"SINGLE",programming:{...programming,variationPercent}});
 after(async()=>{await runAuditBatchWorker({batchId:batch.id,organizationId:member.organizationId});});
 return NextResponse.json({job:{id:batch.id,status:batch.status,mode:batch.mode}},{status:202,headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
export async function auditJobStatus(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember()),params=new URL(request.url).searchParams;
 let id=params.get("id");
 if(!id){const clientId=params.get("clientId");if(!clientId||!(await auditBatchClients(member)).some(c=>c.id===clientId))throw Object.assign(Error("Cliente não disponível."),{status:404});
  const [latest]=await prisma.$queryRaw<Array<{id:string}>>`SELECT b.id FROM "AuditBatch" b JOIN "AuditBatchItem" i ON i."batchId"=b.id WHERE b."organizationId"=${member.organizationId} AND i."clientId"=${clientId} AND b.mode IN ('SINGLE','WARM') AND b."createdById"=${member.userId} ORDER BY b."createdAt" DESC LIMIT 1`;id=latest?.id;
 }
 if(!id)return NextResponse.json({job:null},{headers:auditPrivateHeaders});
 const batch=await getAccessibleBatch(member,id);
 const rows=await prisma.$queryRaw<Array<{closingPending:import("../closing-pending").ClosingPending|null;auditId:string|null;phase:string;progress:AuditReadProgress|null;nextAttemptAt:Date|null;status:string;recordCount:number;segmentCount:number;segmentsDone:number;lastError:string|null;readAt:string|null;balances:AuditAccountBalance[]|null}>>`SELECT CASE WHEN status='READY_REVIEW' THEN reading#>'{analysisContext,closingPending}' ELSE NULL END AS "closingPending","auditId",phase,progress,"nextAttemptAt",status,"recordCount","segmentCount","segmentsDone","lastError",reading->>'readAt' AS "readAt",reading#>'{analysisContext,accountBalances}' AS balances FROM "AuditBatchItem" WHERE "batchId"=${id}`;
 const items=rows.map(({balances,...item})=>({...item,progress:auditItemProgress(item),balanceCoverage:closingBalanceCoverage(balances,batch.periodEnd)}));
 return NextResponse.json({job:{id,status:batch.status,mode:batch.mode,items}},{headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
