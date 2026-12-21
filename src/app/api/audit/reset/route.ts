import {NextResponse} from "next/server";
import {getAuditMember} from "@/modules/audit/auth";
import {auditResetCounts,prepareAuditReset,executeAuditReset,getAuditResetBackup} from "@/modules/audit/server/reset";
import {auditBatchError,auditPrivateHeaders} from "@/modules/audit/server/batch-api";
export const maxDuration=120;
export async function GET(request:Request){try{const member=await getAuditMember(),id=new URL(request.url).searchParams.get("backupId");if(id)return NextResponse.json(await getAuditResetBackup(member,id),{headers:{...auditPrivateHeaders,"Content-Disposition":"attachment; filename=auditorias-recuperacao.json"}});return NextResponse.json(await auditResetCounts(member),{headers:auditPrivateHeaders});}catch(error){return auditBatchError(error);}}
export async function POST(){try{return NextResponse.json(await prepareAuditReset(await getAuditMember()),{headers:auditPrivateHeaders});}catch(error){return auditBatchError(error);}}
export async function DELETE(request:Request){try{return NextResponse.json(await executeAuditReset(await getAuditMember(),await request.json()),{headers:auditPrivateHeaders});}catch(error){return auditBatchError(error);}}
