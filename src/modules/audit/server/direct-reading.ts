import {collectDirectMovements} from "./direct-movements";
import {documentAuditReading} from "./document-reading";
import type {AuditProgressReporter} from "../batch-progress";
export async function readDirectAuditStatement(clientId:string,start:string,end:string,options:{deadline?:number;onProgress?:AuditProgressReporter}={}){
 await options.onProgress?.({stage:"SOURCE_CURRENT",percent:5,detail:"Consultando pagamentos, recebimentos e transferências no CA"});
 const source=await collectDirectMovements(clientId,start,end,{deadline:options.deadline,verify:true,onProgress:options.onProgress});
 if(!source.verified)throw Error("A coleta direta do CA ainda não concluiu a leitura de controle.");
 const reading=documentAuditReading(clientId,start,end,{movements:source.movements,historyMovements:source.historyMovements},{allowEmpty:true});
 reading.readAt=source.collectedAt;
 reading.analysisContext={...reading.analysisContext as object,source:"CONTA_AZUL_MOVEMENTS",sourceProof:{verified:source.verified,method:"CA_PAYMENTS_AND_TRANSFERS",rows:source.movements.length+source.historyMovements.length,streams:source.trace.filter(p=>p.page===1&&!p.control).length,controls:source.trace.filter(p=>p.page===1&&p.control).length},trace:source.trace};
 reading.limitations=source.limitations;
 await options.onProgress?.({stage:"VERIFY_CURRENT",percent:60,detail:`${reading.rows.length} movimentos conferidos por data efetiva e referência do CA`});
 return reading;
}
