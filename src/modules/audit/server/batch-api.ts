import {NextResponse} from "next/server";
import {ZodError} from "zod";
import {AuditConflict} from "./workflow";
export const auditPrivateHeaders={"Cache-Control":"private, no-store"};
export function auditBatchError(error:unknown){
 const status=error&&typeof error==="object"&&"status"in error?Number(error.status):error instanceof ZodError?400:error instanceof AuditConflict?409:503;
 const message=error instanceof ZodError?"Revise os campos informados antes de continuar.":status>=400&&status<500&&error instanceof Error?error.message:"Não foi possível concluir esta operação da auditoria. Atualize a tela e tente novamente.";
 return NextResponse.json({error:message},{status:status>=400&&status<=599?status:503,headers:auditPrivateHeaders});
}
