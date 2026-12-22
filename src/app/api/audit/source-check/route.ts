import {NextResponse} from "next/server";
import {getAuditMember,isAuditAdministrator} from "@/modules/audit/auth";
import {requireBatchPermission,auditBatchClients} from "@/modules/audit/server/batch-access";
import {collectDirectMovements} from "@/modules/audit/server/direct-movements";
import {auditBatchError,auditPrivateHeaders} from "@/modules/audit/server/batch-api";
import {statementControl} from "@/modules/audit/statement-policy";
export const maxDuration=300;
export async function GET(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember());if(!isAuditAdministrator(member.role))return NextResponse.json({error:"Conferência da integração reservada à administração."},{status:403});
 const params=new URL(request.url).searchParams,clientId=params.get("clientId")||"",client=(await auditBatchClients(member)).find(c=>c.id===clientId);
 if(!client)return NextResponse.json({error:"Cliente não disponível."},{status:404});
 const result=await collectDirectMovements(clientId,params.get("start")||"",params.get("end")||"",{verify:true}).catch(error=>{throw Object.assign(Error(error instanceof Error?error.message:"Falha na coleta direta do CA."),{status:422});});
 return new NextResponse(JSON.stringify({...result,control:statementControl(result.movements,result.historyMovements)},null,2),{headers:{...auditPrivateHeaders,"Content-Type":"application/json; charset=utf-8","Content-Disposition":'attachment; filename="conferencia-movimentos-ca.json"'}});
 }catch(error){return auditBatchError(error);}}
