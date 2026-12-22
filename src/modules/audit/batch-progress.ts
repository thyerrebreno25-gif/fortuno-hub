export type AuditReadProgress={stage:string;percent:number;detail:string};
export type AuditProgressReporter=(progress:AuditReadProgress)=>Promise<void>;
import {statementRequiredMessage} from "./statement-policy";
type ProgressItem={status:string;phase:string;segmentCount:number;segmentsDone:number;progress?:AuditReadProgress|null;lastError?:string|null};
/** Percent describes completed processing stages, not an estimate of elapsed time. */
export function auditItemProgress(item:ProgressItem):AuditReadProgress{
 if(["READY_REVIEW","SENT"].includes(item.status))return {stage:"COMPLETE",percent:100,detail:"Análise concluída · aguarda revisão do gestor"};
 if(item.status==="FAILED"&&statementRequiredMessage(item.lastError))return {stage:"AWAITING_STATEMENT",percent:0,detail:"Aguardando importação do extrato · IA não iniciada"};
 const saved=item.progress&&typeof item.progress.stage==="string"&&typeof item.progress.detail==="string"&&Number.isFinite(item.progress.percent)?item.progress:null;
 const percent=item.phase==="AI"?Math.min(99,75+Math.floor(24*Math.max(0,item.segmentsDone)/Math.max(1,item.segmentCount))):Math.min(74,Math.max(0,Number.isFinite(saved?.percent)?saved!.percent:0));
 if(item.status==="FAILED")return {stage:"FAILED",percent,detail:"Interrompida · confira o motivo abaixo"};
 if(item.status==="BUDGET_WAIT")return {stage:"BUDGET_WAIT",percent,detail:"Aguardando cota da IA · progresso preservado"};
 if(item.phase==="AI")return {stage:"AI",percent,detail:`IA: ${item.segmentsDone} de ${item.segmentCount} segmentos concluídos`};
 if(item.status==="QUEUED")return {stage:"QUEUED",percent,detail:percent?"Na fila para retomar a leitura":"Aguardando início da leitura"};
 return saved?{...saved,percent}:{stage:"READING",percent:0,detail:"Conectando ao Conta Azul"};
}
