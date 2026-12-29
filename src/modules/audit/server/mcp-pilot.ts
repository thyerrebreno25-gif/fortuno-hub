import "server-only";
import {withContaAzulUsage} from "@/modules/conta-azul/usage";
import {NextResponse} from "next/server";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {getAuditMember} from "../auth";
import {auditBatchClients,requireBatchPermission} from "./batch-access";
import {auditBatchError,auditPrivateHeaders} from "./batch-api";
import {aiFingerprint,withAIArtifact} from "@/modules/ai/artifacts";
import {contaAzulAuthorizationIdentity} from "@/modules/conta-azul/authorization-identity";
import {createAuditMcpSource,mcpPilotDocument} from "./mcp-source";
import {readDirectAuditStatement} from "./direct-reading";
import {closingAccountBalance} from "@/modules/document-imports/account-balance";
import {auditDate} from "../period";
import {analyzeDirectorStandard} from "../director-engine";
import {directorFacts} from "../director-facts";
import {transitoryBalanceFindings,type AuditAccountBalance} from "../transitory-accounts";
import {closingPendingFrom,closingPendingFindings} from "../closing-pending";
import {auditReadingSegments} from "../batch-model";
import {analyzeAuditPilot,recheckAuditPilotReview} from "./pilot-ai";
import type {McpPilotBase,McpPilotBalances,McpPilotComparison} from "../mcp-pilot-model";
import type {PilotAIReview} from "../pilot-model";
import {compareMcpAudit} from "../mcp-comparison";
import {auditAccountBalances} from "./transitory-balances";
import {auditFindingSuggestion,ADJUSTMENT_SUGGESTION_LABEL} from "../finding-suggestions";
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const bodySchema=z.object({action:z.enum(["probe","collect","balances","compare","analyze","load"]),clientId:z.string().min(1),start:z.string().optional(),end:z.string().optional(),requestKey:z.string().uuid().optional(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/).optional(),index:z.number().int().min(0).max(500).optional()});
export const mcpPilotApi=(request:Request)=>withContaAzulUsage("AUDIT_MCP",()=>handleMcpPilot(request));
async function handleMcpPilot(request:Request){try{
 const member=await requireBatchPermission(await getAuditMember(),"create");
 const clients=await auditBatchClients(member),pilot=clients.find(c=>mcpPilotDocument(c.document));
 if(request.method==="GET")return NextResponse.json({scope:member.organizationId+"."+member.userId,client:pilot?{id:pilot.id,name:pilot.name,document:pilot.document,connected:pilot.contaAzulConnection?.active&&pilot.contaAzulConnection.status==="CONNECTED"}:null},{headers:auditPrivateHeaders});
 const body=bodySchema.parse(await request.json());
 if(!pilot||body.clientId!==pilot.id)throw Object.assign(Error("Piloto restrito à empresa autorizada de validação."),{status:403});
 if(!pilot.contaAzulConnection?.active||pilot.contaAzulConnection.status!=="CONNECTED")throw Object.assign(Error("Reconecte a empresa ao Conta Azul antes de iniciar o piloto."),{status:409});
 const identity=contaAzulAuthorizationIdentity(pilot.contaAzulConnection);
 async function assertIdentity(){const current=await prisma.contaAzulConnection.findUnique({where:{clientId:pilot!.id},select:{id:true,externalTenantId:true,metadata:true,active:true,status:true}});if(!current?.active||current.status!=="CONNECTED"||contaAzulAuthorizationIdentity(current)!==identity)throw Error("A autorização da empresa mudou durante a leitura. Inicie uma nova coleta.");}
 if(body.action==="probe"){
  const source=await createAuditMcpSource(pilot.id,pilot.document!,Date.now()+60000);
  const samples:Record<string,unknown>={company:source.company};
  for(const tool of ["listarContasFinanceiras","buscarCategoriasPorFiltro","buscarCentrosDeCustoPorFiltro"])samples[tool]=await source.call(tool,{pagina:1,tamanho_pagina:100});
  await assertIdentity();return NextResponse.json({samples},{headers:auditPrivateHeaders});
 }
 if(body.action==="collect"){
  const {start,end,requestKey}=body;
  if(!start||!end||!requestKey||!auditDate(start)||!auditDate(end)||start>end||+new Date(end)-+new Date(start)>31*86400000)throw Object.assign(Error("Selecione um período de até 31 dias e inicie uma nova coleta."),{status:400});
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());if(end>=today)throw Object.assign(Error("O piloto exige um fechamento anterior ao dia atual, para não confundir saldo corrente com saldo fechado."),{status:400});
  const fingerprint=aiFingerprint({v:1,transport:"MCP",clientId:pilot.id,identity,start,end,requestKey});
  const saved=await withAIArtifact(member.organizationId,"AUDIT_MCP_PILOT",fingerprint,async()=>{
   const deadline=Date.now()+235000,source=await createAuditMcpSource(pilot.id,pilot.document!,deadline);
   async function all(tool:string){const rows:unknown[]=[],ids=new Set<string>();let expected:number|null=null;for(let page=1;page<=100;page++){
    const payload=await source.call(tool,{pagina:page,tamanho_pagina:100}),root=record(payload),items=Array.isArray(payload)?payload:root.itens;
    if(!Array.isArray(items))throw Error(`O MCP não confirmou a lista de ${tool}.`);
    if(!Array.isArray(payload)){if(typeof root.itens_totais!=="number"||!Number.isInteger(root.itens_totais)||root.itens_totais<0||expected!==null&&expected!==root.itens_totais)throw Error("Total de cadastros MCP não confirmado.");expected=root.itens_totais;}
    for(const value of items){const r=record(value);if(typeof r.id!=="string"||ids.has(r.id))throw Error("Cadastro MCP repetido ou sem identificador.");ids.add(r.id);rows.push(value);}
    if(expected!==null?rows.length===expected:items.length<100)return rows;
    if(!items.length||expected!==null&&rows.length>expected)throw Error("Cadastros MCP incompletos.");
   }throw Error("A lista de cadastros MCP excedeu a coleta integral.");}
   const accounts=await all("listarContasFinanceiras") as McpPilotBase["accounts"],categories=await all("buscarCategoriasPorFiltro"),costCenters=await all("buscarCentrosDeCustoPorFiltro");
   const reading=await readDirectAuditStatement(pilot.id,start,end,{deadline,request:source.request,pageSize:100});
   reading.sourceIdentity=identity;reading.analysisContext={...record(reading.analysisContext),transport:"MCP",company:source.company,toolCalls:source.trace};
   reading.limitations=[...reading.limitations,"Leitura MCP conferida por paginação e segunda consulta da mesma origem. A comparação com o extrato original e a conciliação bancária ainda dependem de validação do gestor."];
   await assertIdentity();return {clientId:pilot.id,company:source.company,reading,accounts,categories,costCenters,catalog:source.catalog,calls:source.trace.length,collectedAt:new Date().toISOString()} satisfies McpPilotBase;
  });return NextResponse.json({fingerprint,base:saved.result,cached:saved.cached},{headers:auditPrivateHeaders});
 }
 if(!body.fingerprint)throw Object.assign(Error("Colete uma base MCP antes de continuar."),{status:400});
 const [stored]=await prisma.$queryRaw<Array<{result:McpPilotBase}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind='AUDIT_MCP_PILOT' AND fingerprint=${body.fingerprint} AND status='READY' AND "expiresAt">NOW()`;
 const base=stored?.result;if(!base||base.clientId!==pilot.id||base.reading.sourceIdentity!==identity)throw Object.assign(Error("Base indisponível ou autorização alterada. Inicie uma nova coleta."),{status:409});
 const balanceKey=aiFingerprint({v:1,base:body.fingerprint,closing:base.reading.end});
 if(body.action==="balances"){
  const saved=await withAIArtifact(member.organizationId,"AUDIT_MCP_BALANCES",balanceKey,async()=>{
   const deadline=Date.now()+235000,source=await createAuditMcpSource(pilot.id,pilot.document!,deadline),accounts:AuditAccountBalance[]=[],cache=new Map<string,Promise<unknown>>();
   const req:typeof source.request=async<T>(id:string,path:string,init?:RequestInit):Promise<T>=>{if(path.endsWith("/saldo-atual"))return source.request<T>(id,path,init);let p=cache.get(path);if(!p){p=source.request<unknown>(id,path,init);cache.set(path,p);}return await p as T;};
   for(const account of base.accounts){if(typeof account.id!=="string"||typeof account.nome!=="string")throw Error("Conta MCP sem identificação.");const result=await closingAccountBalance(pilot.id,account.id,base.reading.end,new Date(),deadline,req);accounts.push({id:account.id,name:account.nome,type:account.tipo||"",...result,date:base.reading.end,reference:"CLOSING"});}
   const director=analyzeDirectorStandard({rows:directorFacts(base.reading,accounts),start:base.reading.start,end:base.reading.end,historyStart:base.reading.history.start,clientName:pilot.name,source:"CONTA_AZUL_MOVEMENTS"});
   const findings=[...director.findings,...closingPendingFindings(closingPendingFrom(base.reading.analysisContext)),...transitoryBalanceFindings(accounts)].map(f=>({...f,evidence:[...f.evidence,{label:ADJUSTMENT_SUGGESTION_LABEL,value:auditFindingSuggestion(f)}]}));
   const reading={...base.reading,analysisContext:{...record(base.reading.analysisContext),accountBalances:accounts,directorCandidates:director.findings,director:{version:director.version,coverage:director.coverage,context:director.context}}};
   await assertIdentity();return {accounts,findings,reading,segments:auditReadingSegments(reading.rows).length,calls:source.trace.length} satisfies McpPilotBalances;
  });return NextResponse.json({balances:saved.result,cached:saved.cached},{headers:auditPrivateHeaders});
 }
 const [balanceStored]=await prisma.$queryRaw<Array<{result:McpPilotBalances}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind='AUDIT_MCP_BALANCES' AND fingerprint=${balanceKey} AND status='READY' AND "expiresAt">NOW()`;
 const compareKey=aiFingerprint({v:1,base:body.fingerprint,balanceKey});
 if(body.action==="compare"){
  if(!balanceStored)throw Object.assign(Error("Confira os saldos antes da comparação."),{status:409});
  const saved=await withAIArtifact(member.organizationId,"AUDIT_MCP_COMPARE",compareKey,async()=>{
   const deadline=Date.now()+235000,control=await readDirectAuditStatement(pilot.id,base.reading.start,base.reading.end,{deadline:deadline-60000,pageSize:100}),accounts=await auditAccountBalances(pilot.id,base.reading.end,deadline);
   const comparison=compareMcpAudit(base.reading,balanceStored.result.accounts,control,accounts);
   await assertIdentity();return {...comparison,checkedAt:new Date().toISOString(),limitation:"Comparação de duas interfaces do Conta Azul. Confirma a consistência do transporte e dos valores disponíveis, mas não substitui o extrato original nem a conciliação bancária do gestor."} satisfies McpPilotComparison;
  });return NextResponse.json({comparison:saved.result},{headers:auditPrivateHeaders});
 }
 const [comparison]=await prisma.$queryRaw<Array<{result:McpPilotComparison}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind='AUDIT_MCP_COMPARE' AND fingerprint=${compareKey} AND status='READY' AND "expiresAt">NOW()`;
 if(body.action==="load"){
  const reviews=[];
  if(balanceStored&&comparison?.result.matches)for(let index=0;index<balanceStored.result.segments;index++){const key=aiFingerprint({v:1,base:body.fingerprint,balanceKey,index});const [saved]=await prisma.$queryRaw<Array<{result:PilotAIReview}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${member.organizationId} AND kind='AUDIT_MCP_REVIEW' AND fingerprint=${key} AND status='READY' AND "expiresAt">NOW()`;if(!saved)break;reviews.push({review:saved.result,cached:true});}
  return NextResponse.json({base,balances:balanceStored?.result||null,comparison:comparison?.result||null,reviews},{headers:auditPrivateHeaders});
 }
 if(!balanceStored)throw Object.assign(Error("Confira os saldos antes de iniciar a IA."),{status:409});
 if(!comparison?.result.matches)throw Object.assign(Error("A comparação entre MCP e API precisa estar concluída e consistente antes da IA."),{status:409});
 const complete=balanceStored.result.reading,chunks=auditReadingSegments(complete.rows),index=body.index??0;if(!chunks[index])throw Object.assign(Error("Segmento de análise inválido."),{status:400});
 const refs=new Set(chunks[index].map(r=>r.ref)),context=record(complete.analysisContext),candidates=Array.isArray(context.directorCandidates)?context.directorCandidates as McpPilotBalances["findings"]:[];
 const pending=closingPendingFrom(context);
 const segment={...complete,rows:chunks[index],analysisContext:{source:"CONTA_AZUL_MOVEMENTS",transport:"MCP",criteriaVersion:2,accountBalances:balanceStored.result.accounts,closingPending:pending?{date:pending.date,payable:pending.payable,receivable:pending.receivable,unconfirmed:pending.unconfirmed,limitations:pending.limitations}:null,directorCandidates:candidates.filter(f=>f.evidence.some(e=>refs.has(e.label)))},segment:{index:index+1,count:chunks.length,totalRows:complete.rows.length}};
 const review=await withAIArtifact(member.organizationId,"AUDIT_MCP_REVIEW",aiFingerprint({v:1,base:body.fingerprint,balanceKey,index}),()=>analyzeAuditPilot({organizationId:member.organizationId,userId:member.userId},segment,[],"AUDIT_PILOT"));
 await assertIdentity();return NextResponse.json({review:recheckAuditPilotReview(review.result,segment,[]),cached:review.cached},{headers:auditPrivateHeaders});
 }catch(error){if(error instanceof z.ZodError)return auditBatchError(error);const status=error&&typeof error==="object"&&"status"in error?Number(error.status):502;return NextResponse.json({error:error instanceof Error?error.message.slice(0,900):"Falha no piloto MCP."},{status:status>=400&&status<=599?status:502,headers:auditPrivateHeaders});}}
