import {collectDirectMovements} from "./direct-movements";
import {documentAuditReading} from "./document-reading";
import type {AuditProgressReporter} from "../batch-progress";
import {collectClosingPending} from "./closing-pending";
import {contaAzulRequest} from "@/modules/purchase-invoices/server/conta-azul";
import {aiFingerprint} from "@/modules/ai/artifacts";
import {withContaAzulUsage} from "@/modules/conta-azul/usage";
type ReadOptions={deadline?:number;onProgress?:AuditProgressReporter;request?:typeof contaAzulRequest;pageSize?:number;scalable?:boolean};
export const readDirectAuditStatement=(clientId:string,start:string,end:string,options:ReadOptions={})=>withContaAzulUsage(options.request?"AUDIT_MCP":"AUDIT_READ",()=>readStatement(clientId,start,end,options));
async function readStatement(clientId:string,start:string,end:string,options:ReadOptions){
 const deadline=options.deadline??Date.now()+210000,responses=new Map<string,Promise<unknown>>();
 const request:typeof contaAzulRequest=async<T>(id:string,path:string,init?:RequestInit):Promise<T>=>{init?.signal?.throwIfAborted();let response=responses.get(path);if(!response){response=(options.request||contaAzulRequest)<unknown>(id,path,init);responses.set(path,response);}return await response as T;};
 await options.onProgress?.({stage:"SOURCE_CURRENT",percent:5,detail:"Consultando pagamentos, recebimentos e transferências no CA"});
 const source=await collectDirectMovements(clientId,start,end,{deadline,request,pageSize:options.pageSize,scalable:options.scalable,verify:true,onProgress:options.onProgress});
 if(!source.verified)throw Error("A coleta direta do CA ainda não concluiu a leitura de controle.");
 const movements=source.movements.filter(r=>r.sourceKind!=="OPEN"),historyMovements=source.historyMovements.filter(r=>r.sourceKind!=="OPEN");
 const reading=documentAuditReading(clientId,start,end,{movements,historyMovements},{allowEmpty:true,trustedSource:options.scalable});
 reading.readAt=source.collectedAt;
 await options.onProgress?.({stage:"CLOSING_PENDING",percent:45,detail:"Conferindo pendências com vencimento no período auditado"});
 const closingPending=await collectClosingPending(clientId,start,end,{deadline,request,pageSize:options.pageSize,scalable:options.scalable,onProgress:options.onProgress});
 reading.hash=aiFingerprint({statement:reading.hash,closingPending:closingPending.rows});
 reading.analysisContext={...reading.analysisContext as object,source:"CONTA_AZUL_MOVEMENTS",closingPending,sourceProof:{verified:source.verified,method:"CA_PAYMENTS_AND_TRANSFERS",rows:movements.length+historyMovements.length,streams:source.trace.filter(p=>p.page===1&&!p.control).length,controls:source.trace.filter(p=>p.page===1&&p.control).length},trace:source.trace};
 reading.limitations=source.limitations;
 reading.limitations=[...reading.limitations,...closingPending.limitations];
 await options.onProgress?.({stage:"VERIFY_CURRENT",percent:64,detail:`${reading.rows.length} movimentos e ${closingPending.rows.length} pendências de fechamento conferidos`});
 return reading;
}
