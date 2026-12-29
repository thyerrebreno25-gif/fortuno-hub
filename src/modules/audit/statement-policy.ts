import type {PilotReading} from "./server/pilot-reading";
import type {AuditMovement} from "./types";
export function statementControl(movements:AuditMovement[],history:AuditMovement[]=[]){return {currentRows:movements.length,historyRows:history.length,incomingCents:movements.filter(r=>r.amount>0).reduce((s,r)=>s+Math.round(r.amount*100),0),outgoingCents:movements.filter(r=>r.amount<0).reduce((s,r)=>s+Math.round(Math.abs(r.amount)*100),0)};}
export const EXACT_STATEMENT_REQUIRED="Aguardando o Extrato de Movimentações deste cliente e período. A consulta de títulos por vencimento não substitui o extrato; nenhum ajuste ou consumo de IA foi liberado sobre essa base.";
export function statementRequiredMessage(value:unknown){return typeof value==="string"&&value.startsWith("Aguardando o Extrato de Movimentações");}
export function isExactStatement(reading:PilotReading|null|undefined){
 if(!reading?.verified||reading.basis!=="movimentacao"||!Array.isArray(reading.documentEntries))return false;
 if(!reading.documentEntries.length){const context=reading.analysisContext as {source?:string;sourceProof?:{verified?:boolean;rows?:number;streams?:number;controls?:number}}|null,proof=context?.sourceProof;return !reading.rows.length&&context?.source==="CONTA_AZUL_MOVEMENTS"&&proof?.verified===true&&proof.rows===0&&typeof proof.streams==="number"&&proof.streams>=5&&proof.controls===proof.streams;}
 const movements=reading.documentEntries.filter(r=>r.kind==="MOVEMENT");
 const refs=new Set(movements.map(r=>r.ref));
 const segment=reading.segment;
 const coverage=segment?Number.isInteger(segment.index)&&segment.index>=1&&segment.index<=segment.count&&segment.totalRows===movements.length&&reading.rows.length<=movements.length:reading.rows.length===movements.length;
 return movements.length>0&&refs.size===movements.length&&coverage&&movements.every(r=>typeof r.date==="string"&&typeof r.amount==="number"&&Number.isFinite(r.amount))&&new Set(reading.rows.map(r=>r.ref)).size===reading.rows.length&&reading.rows.every(r=>refs.has(r.ref));
}
export function requireExactStatement(reading:PilotReading|null|undefined){if(!isExactStatement(reading))throw Error(EXACT_STATEMENT_REQUIRED);}
export function retiredAutomaticFinding(finding:{source?:string|null;ruleCode?:string|null}){return finding.source==="AUTOMATIC"&&!finding.ruleCode?.startsWith("STATEMENT_")&&!finding.ruleCode?.startsWith("CA_TRANSITORY_")&&!finding.ruleCode?.startsWith("CA_CLOSING_PENDING_")&&!finding.ruleCode?.startsWith("MCP_TAX_");}
