import {auditReadingSegments} from "../batch-model";
import {z} from "zod";
import {randomUUID} from "node:crypto";
import type {Prisma} from "@/generated/prisma/client";
import {aiFingerprint} from "@/modules/ai/artifacts";
import {pilotTotals,type PilotSourceRow} from "../pilot-model";
import type {PilotReading} from "./pilot-reading";
import type {BatchMember} from "../batch-model";
import {auditDate} from "../period";
import {saveStatement} from "./stored-statement";
import {statementControl} from "../statement-policy";
const movement=z.object({id:z.string(),date:z.iso.date(),description:z.string().max(10000),sourceDescription:z.string().optional(),sourceKind:z.enum(["SETTLEMENT","OPEN","TRANSFER"]).optional(),sourceId:z.string().optional(),parcelId:z.string().nullable().optional(),accountId:z.string().nullable().optional(),counterparty:z.string().nullable(),category:z.string().nullable(),categories:z.array(z.string()).optional(),categoryAllocations:z.array(z.object({name:z.string(),amount:z.number().finite()})).optional(),competenceDate:z.iso.date().nullable().optional(),accountName:z.string().nullable().optional(),situation:z.string().nullable(),amount:z.number().finite(),balance:z.number().finite().nullable(),monthKey:z.string(),sourcePage:z.number().int().positive(),sourceText:z.string().max(20000)});
const dreRow=z.object({category:z.string(),values:z.record(z.string(),z.number().finite()),level:z.number(),sourcePage:z.number(),sourceText:z.string()});
const input=(trustedSource=false)=>z.object({movements:z.array(movement).max(trustedSource?1000000:25000),historyMovements:z.array(movement).max(trustedSource?1000000:25000).optional().default([]),dre:z.object({rows:z.array(dreRow).max(5000),months:z.array(z.string()),company:z.string().nullable()}).nullable().optional()});
export function documentAuditReading(clientId:string,start:string,end:string,body:unknown,options:{allowEmpty?:boolean;trustedSource?:boolean}={}):PilotReading{
 if(!auditDate(start)||!auditDate(end)||start>end)throw Error("Confira o início e o fim do período da auditoria.");
 if(!options.trustedSource&&Buffer.byteLength(JSON.stringify(body))>3500000)throw Error("Os dados excedem o limite da análise por PDF. Divida o período sem omitir arquivos.");
 const validation=input(Boolean(options.trustedSource)).safeParse(body);if(!validation.success)throw Error("Não foi possível confirmar a base completa do relatório. Atualize a tela e envie novamente o extrato com as movimentações e valores válidos.");
 const parsed=validation.data;
 if(!parsed.movements.length&&!options.allowEmpty)throw Error("O extrato não informou movimentos no período selecionado.");
 if(parsed.movements.some(r=>r.date<start||r.date>end))throw Error("O extrato contém movimentações fora do período informado. Ajuste o intervalo ou envie o extrato correspondente antes de auditar.");
 const previousStart=new Date(Date.UTC(Number(start.slice(0,4)),Number(start.slice(5,7))-2,1,12)).toISOString().slice(0,10);
 const historyEnd=new Date(+new Date(start+"T12:00:00Z")-86400000).toISOString().slice(0,10);
 if(parsed.historyMovements.some(r=>r.date<previousStart||r.date>=start))throw Error("A base comparativa deve conter somente o mês imediatamente anterior ao período auditado.");
 const inPeriod=(month:string)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&month>=start.slice(0,7)&&month<=end.slice(0,7);
 if(parsed.dre&&(parsed.dre.months.some(m=>!inPeriod(m))||parsed.dre.rows.some(r=>Object.keys(r.values).some(m=>!inPeriod(m)))))throw Error("A DRE contém competências fora do período informado. Confira os relatórios antes de auditar.");
 const entries=[...parsed.movements.map((r,index)=>({ref:`STATEMENT:CURRENT:${index}`,kind:"MOVEMENT",...r})),...parsed.historyMovements.map((r,index)=>({ref:`STATEMENT:HISTORY:${index}`,kind:"MOVEMENT",...r}))];
 const rows:PilotSourceRow[]=entries.map(entry=>({ref:entry.ref,id:entry.ref,period:entry.date<start?"HISTORY":"CURRENT",flow:entry.amount<0?"PAYABLE":"RECEIVABLE",description:entry.description,counterparty:entry.counterparty,categories:entry.categories||(entry.category?[entry.category]:[]),categoryAllocations:entry.categoryAllocations,costCenters:[],accountName:entry.accountName,accountId:entry.accountId||null,dueDate:entry.date,competenceDate:entry.competenceDate||null,paymentDate:entry.sourceKind==="SETTLEMENT"?entry.date:null,status:entry.situation||"NOT_PROVIDED_IN_STATEMENT",total:Math.abs(entry.amount),paid:entry.sourceKind==="SETTLEMENT"?Math.abs(entry.amount):0,outstanding:entry.sourceKind==="OPEN"?Math.abs(entry.amount):0}));
 return {version:2,clientId,start,end,history:{start:previousStart,end:historyEnd,months:parsed.historyMovements.length?1:0},readAt:new Date().toISOString(),basis:"movimentacao",verified:true,hash:aiFingerprint(entries),rows,documentEntries:entries,pages:{primary:[],control:[]},totals:{currentPayable:pilotTotals(rows.filter(r=>r.period==="CURRENT"&&r.flow==="PAYABLE")),currentReceivable:pilotTotals(rows.filter(r=>r.period==="CURRENT"&&r.flow==="RECEIVABLE")),historyPayable:pilotTotals(rows.filter(r=>r.period==="HISTORY"&&r.flow==="PAYABLE")),historyReceivable:pilotTotals(rows.filter(r=>r.period==="HISTORY"&&r.flow==="RECEIVABLE"))},settlementCoverage:{queried:0,available:0,unavailable:0,notApplicable:rows.length,datedRows:0,withComposition:0},analysisContext:{criteriaVersion:2,source:"PDF_REPORTS",statementControl:statementControl(parsed.movements,parsed.historyMovements),statementRows:parsed.movements.length,historyRows:parsed.historyMovements.length,dreMonths:parsed.dre?.months||[],company:parsed.dre?.company||null},limitations:["Base extraída do Extrato de Movimentações enviado. A IA não teve acesso independente ao CA ou ao banco.","Datas são datas de movimentação do relatório, não vencimentos ou baixas comprovadas. Saldos individuais de contas e situação atual de títulos não foram confirmados.","A ausência de uma categoria no relatório não prova obrigação tributária, trabalhista ou recorrência devida. O gestor precisa conferir documentos."]};
}
export async function queueDocumentAudit(tx:Prisma.TransactionClient,member:BatchMember,audit:{id:string;clientId:string},reading:PilotReading){
 await saveStatement(tx,member.organizationId,reading);
 const id=randomUUID(),itemId=randomUUID();
 await tx.$executeRaw`INSERT INTO "AuditBatch" (id,"organizationId","createdById","reviewerId","periodStart","periodEnd","historyMonths","requestKey",mode) VALUES (${id},${member.organizationId},${member.userId},${member.userId},${reading.start},${reading.end},3,${randomUUID()},'SINGLE')`;
 await tx.$executeRaw`INSERT INTO "AuditBatchItem" (id,"batchId","clientId","auditId",phase,status,reading,"recordCount","segmentCount") VALUES (${itemId},${id},${audit.clientId},${audit.id},'AI','ANALYZING',${JSON.stringify(reading)}::jsonb,${reading.rows.length},${auditReadingSegments(reading.rows).length})`;
 const original=await tx.audit.findUnique({where:{id:audit.id},select:{summary:true}});
 const summary=original?.summary&&typeof original.summary==="object"&&!Array.isArray(original.summary)?original.summary:{};
 await tx.audit.update({where:{id:audit.id},data:{status:"DRAFT",summary:{...summary,source:"PDF_REPORTS",batch:{id,itemId,aiComplete:false},sourceReading:{readAt:reading.readAt,verified:true,rows:reading.rows.length},limitations:reading.limitations}}});
 return id;
}
