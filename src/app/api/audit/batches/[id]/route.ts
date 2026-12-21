import {after,NextResponse} from "next/server";
import {getAuditMember} from "@/modules/audit/auth";
import {getAccessibleBatch,requireBatchPermission} from "@/modules/audit/server/batch-access";
import {auditBatchDetail} from "@/modules/audit/server/batch-store";
import {saveAuditBatchReview,sendAuditBatch,retryAuditBatch} from "@/modules/audit/server/batch-review";
import {runAuditBatchWorker} from "@/modules/audit/server/batch-worker";
import {auditBatchError,auditPrivateHeaders} from "@/modules/audit/server/batch-api";
export const maxDuration=300;
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,context:Context){try{const member=await requireBatchPermission(await getAuditMember()),id=(await context.params).id,url=new URL(request.url);return NextResponse.json(await auditBatchDetail(member,id,url.searchParams.get("itemId"),Number(url.searchParams.get("page")||1),Number(url.searchParams.get("reviewPage")||1)),{headers:auditPrivateHeaders});}catch(error){return auditBatchError(error);}}
export async function POST(request:Request,context:Context){try{
 const member=await requireBatchPermission(await getAuditMember(),"edit"),id=(await context.params).id,body=await request.json();
 if(body.action==="REVIEW")return NextResponse.json(await saveAuditBatchReview(member,id,body),{headers:auditPrivateHeaders});
 if(body.action==="SEND")return NextResponse.json(await sendAuditBatch(member,id),{headers:auditPrivateHeaders});
 if(body.action==="RETRY")await retryAuditBatch(member,id);
 else if(body.action!=="RUN")throw Object.assign(Error("Ação de lote inválida."),{status:400});
 await getAccessibleBatch(member,id);after(async()=>{await runAuditBatchWorker({batchId:id,organizationId:member.organizationId});});
 return NextResponse.json({accepted:true},{status:202,headers:auditPrivateHeaders});
 }catch(error){return auditBatchError(error);}}
