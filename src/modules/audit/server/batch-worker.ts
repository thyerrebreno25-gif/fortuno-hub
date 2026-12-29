import {contaAzulAuthorizationIdentity} from "@/modules/conta-azul/authorization-identity";
import {prepareDailyCollection,saveDailyCollection} from "./daily-collection";
import {McpUsageBlocked} from "@/modules/conta-azul/usage";
import {ContaAzulRateLimitError} from "@/modules/purchase-invoices/server/conta-azul-throttle";
import {closingPendingFrom,closingPendingFindings} from "../closing-pending";
import {auditFindingSuggestion,ADJUSTMENT_SUGGESTION_LABEL} from "../finding-suggestions";
import {analyzeDirectorStandard} from "../director-engine";
import {directorFacts} from "../director-facts";
import {randomUUID} from "node:crypto";
import {claimAuditBatch} from "./batch-queue";
import type {AuditReadProgress} from "../batch-progress";
import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
import {aiFingerprint,withAIArtifact} from "@/modules/ai/artifacts";
import {essentialFinancialResult} from "../essential-review";
import {CONTA_AZUL_AUDIT_CHECKLIST} from "../checklist";
import {auditReadingSegments,batchState,budgetFailure,type BatchRow,type BatchItemRow} from "../batch-model";
import type {PilotReading} from "./pilot-reading";
import {readMcpAuditStatement,readMcpClosingBalances} from "./mcp-reading";
import {openMcpCheckpoint} from "./mcp-checkpoint";
import {McpReadDeferred,namespacedMcpMemo} from "../mcp-checkpoint-model";
import {createAuditMcpSource} from "./mcp-source";
import {readMcpTaxReview} from "./tax-review";
import {auditSegmentContext} from "../ai-segment-context";
import {analyzeAuditPilot,recheckAuditPilotReview} from "./pilot-ai";
import {transitoryBalanceFindings,isTransitoryAccount} from "../transitory-accounts";
import {lockAuditOrganization} from "./epoch";
import {canSuperviseAudit} from "../auth";
import {isAuditAdministrator} from "../auth";
import {auditBatchClients} from "./batch-access";
import {getRolePermissions} from "@/modules/permissions/permissions";
import type {AuditFindingDraft} from "../types";
import {getPreparedReading,savePreparedReading,AUDIT_ANALYSIS_VERSION} from "./preparation";
import type {AuditAccountBalance} from "../transitory-accounts";
import {aiDay,aiDayRange,complimentaryDayRange} from "@/modules/api-usage/model";
import {isExactStatement,requireExactStatement} from "../statement-policy";

export class BatchLeaseLost extends Error{}
async function leasedTransaction<T>(batch:BatchRow,work:(tx:Prisma.TransactionClient)=>Promise<T>){
 return prisma.$transaction(async tx=>{await lockAuditOrganization(tx,batch.organizationId);const [row]=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM "AuditBatch" WHERE id=${batch.id} AND "organizationId"=${batch.organizationId} AND "leaseId"=${batch.leaseId} AND "leaseUntil">NOW() AND status='RUNNING' FOR UPDATE`;if(!row)throw new BatchLeaseLost("Lote interrompido ou reiniciado.");return work(tx);},{timeout:20000});
}
export async function refreshBatchState(batch:BatchRow){
 const items=await prisma.$queryRaw<Array<{status:string}>>`SELECT status FROM "AuditBatchItem" WHERE "batchId"=${batch.id}`;
 const state=batchState(items),status=state==="RUNNING"?"QUEUED":state;await prisma.$executeRaw`UPDATE "AuditBatch" SET status=${status},"updatedAt"=NOW(),"leaseId"=NULL,"leaseUntil"=NULL WHERE id=${batch.id} AND "leaseId"=${batch.leaseId} AND status='RUNNING'`;return status;
}
async function readItem(batch:BatchRow,item:BatchItemRow,deadline:number){
 let lastProgressAt=0,lastStage="",lastPercent=-1,highestPercent=item.progress?.percent||0;
 const onProgress=async(update:AuditReadProgress)=>{
  highestPercent=Math.max(highestPercent,update.percent);const progress={...update,percent:highestPercent};
  if(progress.stage===lastStage&&(progress.percent===lastPercent||Date.now()-lastProgressAt<3000))return;
  await leasedTransaction(batch,async tx=>{await tx.$executeRaw`UPDATE "AuditBatchItem" SET progress=${JSON.stringify(progress)}::jsonb,"updatedAt"=NOW() WHERE id=${item.id} AND "batchId"=${batch.id} AND phase='READ'`;});
  lastProgressAt=Date.now();lastStage=progress.stage;lastPercent=progress.percent;
 };
 await onProgress({stage:"CONNECTING",percent:0,detail:"Validando conexão com o Conta Azul"});
 const client=await prisma.client.findFirst({where:{id:item.clientId,organizationId:batch.organizationId,active:true},select:{id:true,name:true,document:true,contaAzulConnection:{select:{id:true,active:true,status:true,metadata:true,externalTenantName:true,externalTenantId:true}}}});
 if(!client?.contaAzulConnection?.active||client.contaAzulConnection.status!=="CONNECTED")throw Error("Cliente sem conexão ativa com o Conta Azul. Conecte e tente novamente.");
 const sourceIdentity=contaAzulAuthorizationIdentity(client.contaAzulConnection);
 if(!client.document||client.document.replace(/\D/g,"").length!==14)throw Error("Confirme o CNPJ do cadastro antes de auditar pelo MCP.");
 const scope={id:client.id,document:client.document,identity:sourceIdentity,organizationId:batch.organizationId};
 const memo=await openMcpCheckpoint(batch.organizationId,client.id,aiFingerprint({version:1,item:item.id,identity:sourceIdentity}));
 const candidate=batch.mode!=="WARM"?await getPreparedReading(batch.organizationId,client.id,batch.periodStart,batch.periodEnd,batch.historyMonths,sourceIdentity):null;
 const prepared=candidate&&(candidate.analysisContext as Record<string,unknown>|undefined)?.transport==="MCP"?candidate:null;
 const reading:PilotReading=prepared&&isExactStatement(prepared)?prepared:await readMcpAuditStatement(scope,batch.periodStart,batch.periodEnd,Math.min(deadline-5000,Date.now()+195000),memo,onProgress);
 requireExactStatement(reading);
 const latestAuthorization=await prisma.contaAzulConnection.findUnique({where:{clientId:client.id},select:{id:true,externalTenantId:true,metadata:true,active:true,status:true}});
 if(!latestAuthorization?.active||latestAuthorization.status!=="CONNECTED"||contaAzulAuthorizationIdentity(latestAuthorization)!==sourceIdentity)throw Error("A autorização do Conta Azul mudou durante a coleta. Sincronize novamente.");
 if(batch.mode==="WARM"){
  const stored={...reading,sourceIdentity};
  const dailySource=await createAuditMcpSource(client.id,client.document,deadline,namespacedMcpMemo(memo,"daily-status"));
  const snapshot=await prepareDailyCollection(batch.organizationId,stored,Math.min(deadline-5000,Date.now()+60000),dailySource.request);
  await leasedTransaction(batch,async tx=>{
   if(!batch.requestKey?.startsWith("daily-ca-"))await savePreparedReading(tx,batch.organizationId,stored,batch.historyMonths);await saveDailyCollection(tx,batch.organizationId,snapshot);
   const progress={stage:"COMPLETE",percent:100,detail:"Dados armazenados · sem análise de IA"};
   await tx.$executeRaw`UPDATE "AuditBatchItem" SET reading=${JSON.stringify(stored)}::jsonb,progress=${JSON.stringify(progress)}::jsonb,"recordCount"=${reading.rows.length},status='READY_REVIEW',"lastError"=NULL,"updatedAt"=NOW(),revision=revision+1 WHERE id=${item.id} AND "batchId"=${batch.id}`;
  });return;
 }
 const source=(reading.analysisContext as Record<string,unknown>|undefined)?.source==="CONTA_AZUL_MOVEMENTS"?"CONTA_AZUL_MOVEMENTS":reading.documentEntries?"PDF_REPORTS":"CONTA_AZUL_API";
 let balances:AuditAccountBalance[]=[],balanceUnavailable=false;
 await onProgress({stage:"BALANCES",percent:65,detail:"Conferindo saldos no fechamento selecionado"});
 try{balances=await readMcpClosingBalances(scope,reading.end,deadline,memo);}catch(error){if(error instanceof McpReadDeferred||error instanceof ContaAzulRateLimitError||error instanceof McpUsageBlocked)throw error;if(Date.now()>deadline-12000)throw new McpReadDeferred();balanceUnavailable=true;reading.limitations=[...reading.limitations,"Saldos de fechamento não confirmados: "+(error instanceof Error?error.message.slice(0,600):"consulta indisponível")];}
 const taxReview=await readMcpTaxReview(batch.organizationId,scope,reading.start,reading.end,deadline,memo);
 await onProgress({stage:"RULES",percent:74,detail:"Organizando evidências para análise da IA"});
 const director=analyzeDirectorStandard({rows:directorFacts(reading,balances),start:reading.start,end:reading.end,historyStart:reading.history.start,clientName:client.name,source});
 const financial=essentialFinancialResult(director.context.currentRecords,director.context.historyRecords,director.findings);
 const closingPending=closingPendingFrom(reading.analysisContext);
 const pendingFindings=closingPendingFindings(closingPending);
 financial.metrics.payableFindings+=pendingFindings.filter(f=>f.flow==="PAYABLE").length;
 financial.metrics.receivableFindings+=pendingFindings.filter(f=>f.flow==="RECEIVABLE").length;
 if(closingPending){financial.metrics.open=closingPending.payable.count+closingPending.receivable.count;financial.metrics.overdue=closingPending.rows.filter(r=>r.outstandingCents!==null&&r.outstandingCents>0&&r.dueDate<reading.end).length;}
 const findings:AuditFindingDraft[]=[...director.findings,...pendingFindings,...taxReview.findings,...transitoryBalanceFindings(balances.filter(a=>a.balanceCents!==null))].map(f=>({...f,evidence:f.evidence.some(e=>e.label===ADJUSTMENT_SUGGESTION_LABEL)?f.evidence:[...f.evidence,{label:ADJUSTMENT_SUGGESTION_LABEL,value:auditFindingSuggestion(f)}]}));
 const stored:PilotReading={...reading,sourceIdentity,analysisContext:{...reading.analysisContext as object,transport:"MCP",taxReview,director:{version:director.version,coverage:director.coverage,context:director.context},directorCandidates:director.findings,metrics:financial.metrics,accountBalances:balances,balanceUnavailable,criteriaVersion:2,criteria:"Extrato de Movimentações: A IDENTIFICAR, comparação do mesmo pagamento com o mês anterior, competência sustentada e linhas realmente duplicadas no período."}};
 await leasedTransaction(batch,async tx=>{
  await savePreparedReading(tx,batch.organizationId,stored,batch.historyMonths);
  const currentItem=await tx.$queryRaw<Array<{auditId:string|null;phase:string}>>`SELECT "auditId",phase FROM "AuditBatchItem" WHERE id=${item.id} AND "batchId"=${batch.id} FOR UPDATE`;if(!currentItem[0]||currentItem[0].phase!=="READ")throw new BatchLeaseLost("Etapa já processada.");
  const auditId=currentItem[0].auditId||randomUUID();
  if(!currentItem[0].auditId)await tx.audit.create({data:{id:auditId,organizationId:batch.organizationId,clientId:client.id,supervisorId:batch.reviewerId,status:"DRAFT",referenceLabel:`${batch.periodStart} → ${batch.periodEnd} · ${batch.mode==="SINGLE"?"MCP + IA":"MCP + IA · Lote"}`,periodStart:new Date(batch.periodStart+"T12:00:00Z"),periodEnd:new Date(batch.periodEnd+"T12:00:00Z"),healthScore:financial.healthScore,totalChecks:financial.totalChecks,passedChecks:financial.passedChecks,summary:{transport:"MCP",taxReview,closingPending,statementControl:(reading.analysisContext as Record<string,unknown>|undefined)?.statementControl,criteriaVersion:2,source,...(item.programming?{programming:item.programming}:{}),batch:{id:batch.id,itemId:item.id,testMode:batch.testMode,aiComplete:false},tenant:client.contaAzulConnection!.externalTenantName,period:{start:reading.start,end:reading.end,basis:reading.basis},history:{...reading.history,months:reading.history.months??batch.historyMonths},sourceReading:{readAt:reading.readAt,verified:reading.verified,rows:reading.rows.length,totals:reading.totals,settlementCoverage:reading.settlementCoverage},metrics:{...financial.metrics,transitoryAccounts:balances.filter(a=>isTransitoryAccount(a.name,a.type)).length,nonzeroBalances:balances.filter(a=>isTransitoryAccount(a.name,a.type)&&a.balanceCents!==null&&a.balanceCents!==0).length,unavailableBalances:balances.filter(a=>a.balanceCents===null).length},accountBalances:balances,balanceUnavailable,directorAudit:{version:director.version,coverage:director.coverage,context:director.context},basePrepared:Boolean(prepared),limitations:reading.limitations} as unknown as Prisma.InputJsonValue,findings:{create:findings.map(f=>({source:"AUTOMATIC",flow:f.flow||"GENERAL",ruleCode:f.ruleCode,title:f.title,description:f.description,severity:f.severity,subject:f.subject,category:f.category,competence:f.competence,amount:f.amount,evidence:f.evidence as unknown as Prisma.InputJsonValue}))},checklist:{create:CONTA_AZUL_AUDIT_CHECKLIST.map((c,index)=>({...c,position:index+1,mandatory:true}))}}});
  await tx.$executeRaw`UPDATE "AuditBatchItem" SET "auditId"=${auditId},reading=${JSON.stringify(stored)}::jsonb,"recordCount"=${reading.rows.length},"segmentCount"=${auditReadingSegments(reading.rows).length},"segmentsDone"=0,reviews='[]',phase='AI',status='ANALYZING',"lastError"=NULL,"updatedAt"=NOW(),revision=revision+1 WHERE id=${item.id} AND "batchId"=${batch.id}`;
 });
}
async function analyzeItem(batch:BatchRow,item:BatchItemRow,executionUserId:string){
 const reading=item.reading;if(!reading||!item.auditId)throw Error("A base conferida deste cliente está indisponível. Refaça a leitura.");
 requireExactStatement(reading);
 const chunks=auditReadingSegments(reading.rows),index=item.reviews.length;if(index>=chunks.length)throw Error("Estado de cobertura inconsistente. Confira os segmentos antes de tentar novamente.");
 const segment:PilotReading={...reading,analysisContext:auditSegmentContext(reading,chunks[index]),rows:chunks[index],segment:{index:index+1,count:chunks.length,totalRows:reading.rows.length},limitations:reading.limitations};
 const fingerprint=aiFingerprint({v:AUDIT_ANALYSIS_VERSION,citationSchema:1,clientId:reading.clientId,start:reading.start,end:reading.end,hash:reading.hash,sourceIdentity:reading.sourceIdentity,context:segment.analysisContext,index});
 const result=await withAIArtifact(batch.organizationId,"AUDIT_BATCH_SEGMENT",fingerprint,()=>analyzeAuditPilot({organizationId:batch.organizationId,userId:executionUserId},segment,[],"AUDIT_BATCH"));
 const review={...recheckAuditPilotReview(result.result,segment,[]),cached:result.cached};
 await leasedTransaction(batch,async tx=>{
  const [latest]=await tx.$queryRaw<BatchItemRow[]>`SELECT * FROM "AuditBatchItem" WHERE id=${item.id} AND "batchId"=${batch.id} FOR UPDATE`;if(!latest||latest.reviews.length!==index||latest.phase!=="AI")throw new BatchLeaseLost("Segmento já processado.");
  const reviews=[...latest.reviews,review].map((saved,i)=>recheckAuditPilotReview(saved,{...reading,rows:chunks[i],segment:{index:i+1,count:chunks.length,totalRows:reading.rows.length}},[])),complete=reviews.length===chunks.length;
  if(complete){
   const covered=reviews.reduce((sum,r)=>sum+r.analyzedRows,0);if(covered!==reading.rows.length)throw Error("A IA não confirmou a cobertura de todos os títulos. O cliente continua sem conclusão.");
   // AI reviews explain and challenge the existing essential adjustments; they never duplicate them as additional operator tasks.
   const audit=await tx.audit.findUnique({where:{id:item.auditId!},select:{summary:true}});if(!audit)throw new BatchLeaseLost("Auditoria removida.");
   const summary=audit.summary&&typeof audit.summary==="object"&&!Array.isArray(audit.summary)?audit.summary:{};
   await tx.audit.update({where:{id:item.auditId!},data:{status:"ANALYZED",summary:{...summary,batch:{id:batch.id,itemId:item.id,testMode:batch.testMode,aiComplete:true,segments:reviews.length,analyzedRows:covered,models:[...new Set(reviews.map(r=>r.model))]},batchAI:{summaries:reviews.map(r=>r.summary),limitations:[...new Set(reviews.flatMap(r=>r.limitations))],validationNotes:[...new Set(reviews.flatMap(r=>r.validationNotes||[]))],reviews:reviews.map(r=>({model:r.model,reviewedAt:r.reviewedAt,cached:r.cached||false})),inputTokens:reviews.reduce((s,r)=>s+(r.inputTokens||0),0),outputTokens:reviews.reduce((s,r)=>s+(r.outputTokens||0),0),completedAt:new Date().toISOString()}} as Prisma.InputJsonValue}});
  }
  await tx.$executeRaw`UPDATE "AuditBatchItem" SET reviews=${JSON.stringify(reviews)}::jsonb,"segmentsDone"=${reviews.length},status=${complete?"READY_REVIEW":"ANALYZING"},"lastError"=NULL,"updatedAt"=NOW(),revision=revision+1 WHERE id=${item.id} AND "batchId"=${batch.id}`;
 });
}
export async function runAuditBatchWorker(options:{batchId?:string;organizationId?:string;maxMs?:number}={}){
 const until=Date.now()+Math.min(options.maxMs??235000,235000);
 await prisma.$executeRaw`UPDATE "AuditBatchItem" i SET status='ANALYZING',"nextAttemptAt"=NULL,"updatedAt"=NOW() FROM "AuditBatch" b WHERE b.id=i."batchId" AND b.status='PAUSED_BUDGET' AND i.status='BUDGET_WAIT' AND i."nextAttemptAt"<=NOW()`;
 await prisma.$executeRaw`UPDATE "AuditBatch" b SET status='QUEUED',"updatedAt"=NOW() WHERE b.status='PAUSED_BUDGET' AND NOT EXISTS(SELECT 1 FROM "AuditBatchItem" i WHERE i."batchId"=b.id AND i.status='BUDGET_WAIT')`;
 const batch=await claimAuditBatch(options);
 if(!batch)return {processed:0};
 let processed=0;
 try{
  const member=await prisma.organizationMember.findFirst({where:{organizationId:batch.organizationId,userId:batch.reviewerId,active:true},select:{id:true,role:true,isTeamLeader:true,teamMembers:{select:{userId:true}}}}),permissions=member?await getRolePermissions(batch.organizationId,member.role):null;
  if(!member||!canSuperviseAudit(member.role,member.isTeamLeader))throw Error("O gestor responsável não está mais ativo para revisar a Auditoria.");
  let executionUserId=batch.reviewerId;
  if(!permissions?.AUDIT.canView||!permissions.AUDIT.canEdit){
   // A Master may initiate a portfolio for a supervisor who lacks the Audit UI.
   // Execute with the initiating administrator's existing rights; do not grant
   // the reviewer new permissions or change the assigned portfolio/reviewer.
   const creator=await prisma.organizationMember.findFirst({where:{organizationId:batch.organizationId,userId:batch.createdById,active:true},select:{role:true}});
   const creatorPermissions=creator&&isAuditAdministrator(creator.role)?await getRolePermissions(batch.organizationId,creator.role):null;
   if(!creatorPermissions?.AUDIT.canView||!creatorPermissions.AUDIT.canEdit)throw Error("O gestor revisor e o administrador que iniciou o lote não possuem autorização ativa para executar a Auditoria.");
   executionUserId=batch.createdById;
  }
  if(!isAuditAdministrator(member.role)){const permitted=new Set((await auditBatchClients({...member,userId:batch.reviewerId,organizationId:batch.organizationId})).map(c=>c.id)),items=await prisma.$queryRaw<Array<{clientId:string}>>`SELECT "clientId" FROM "AuditBatchItem" WHERE "batchId"=${batch.id}`;if(items.some(i=>!permitted.has(i.clientId)))throw Error("A carteira do gestor mudou. O administrador deve revisar o acesso antes da retomada.");}
  const deferredIds:string[]=[];
  while(until-Date.now()>75000){
   const [item]=await prisma.$queryRaw<BatchItemRow[]>`SELECT * FROM "AuditBatchItem" WHERE "batchId"=${batch.id} AND status IN ('QUEUED','READING','ANALYZING') AND ("nextAttemptAt" IS NULL OR "nextAttemptAt"<=NOW()) AND NOT(id=ANY(${deferredIds}::text[])) ORDER BY CASE WHEN phase='AI' THEN 0 ELSE 1 END,"createdAt" LIMIT 1`;
   if(item&&deferredIds.includes(item.id))break;
   if(!item)break;if(item.phase==="AI"&&until-Date.now()<100000)break;
   await leasedTransaction(batch,async tx=>{await tx.$executeRaw`UPDATE "AuditBatchItem" SET status=${item.phase==="READ"?"READING":"ANALYZING"},"lastError"=NULL,"nextAttemptAt"=NULL,attempts=attempts+1,"updatedAt"=NOW() WHERE id=${item.id}`;});
   try{if(batch.mode==="WARM"&&item.phase!=="READ")throw Error("A coleta sem IA recebeu uma etapa inválida. Reagende somente a leitura.");if(item.phase==="READ")await readItem(batch,item,Math.min(until-5000,Date.now()+210000));else await analyzeItem(batch,item,executionUserId);processed++;}
   catch(error){if(error instanceof BatchLeaseLost)throw error;
    if(item.phase==="READ"&&(error instanceof ContaAzulRateLimitError||error instanceof McpReadDeferred)){await leasedTransaction(batch,async tx=>{await tx.$executeRaw`UPDATE "AuditBatchItem" SET status='QUEUED',"nextAttemptAt"=${error instanceof ContaAzulRateLimitError?error.retryAt:new Date(Date.now()+3000)},"lastError"=${error.message},"updatedAt"=NOW(),revision=revision+1 WHERE id=${item.id} AND "batchId"=${batch.id}`;});deferredIds.push(item.id);continue;}
    const message=error instanceof Error?error.message:"Não foi possível concluir este cliente.",budget=item.phase==="AI"&&budgetFailure(message),retryAt=budget?(/tokens|cota|margem/i.test(message)?complimentaryDayRange().end:aiDayRange(aiDay()).end):null;await leasedTransaction(batch,async tx=>{await tx.$executeRaw`UPDATE "AuditBatchItem" SET status=${budget?"BUDGET_WAIT":"FAILED"},"nextAttemptAt"=${retryAt},"lastError"=${message.slice(0,900)},"updatedAt"=NOW(),revision=revision+1 WHERE id=${item.id} AND "batchId"=${batch.id}`;});if(budget)break;}
  }
  await refreshBatchState(batch);return {processed};
 }catch(error){
  if(!(error instanceof BatchLeaseLost))await prisma.$executeRaw`UPDATE "AuditBatch" SET status='PARTIAL',"lastError"=${error instanceof Error?error.message.slice(0,500):"Falha no processamento do lote."},"leaseId"=NULL,"leaseUntil"=NULL,"updatedAt"=NOW() WHERE id=${batch.id} AND "leaseId"=${batch.leaseId} AND status='RUNNING'`;
  return {processed,error:true};
 }finally{await prisma.$executeRaw`UPDATE "AuditBatch" SET "leaseId"=NULL,"leaseUntil"=NULL WHERE id=${batch.id} AND "leaseId"=${batch.leaseId}`;}
}
