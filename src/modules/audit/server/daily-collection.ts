import {contaAzulAuthorizationIdentity} from "@/modules/conta-azul/authorization-identity";
import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
import type {PilotReading} from "./pilot-reading";
import {closingPendingFrom} from "../closing-pending";
import {contaAzulRequest} from "@/modules/purchase-invoices/server/conta-azul";
import {aiFingerprint} from "@/modules/ai/artifacts";
import {documentAuditReading} from "./document-reading";
import {collectClosingPending} from "./closing-pending";
import {isExactStatement} from "../statement-policy";

export const DAILY_COLLECTION_KIND="CA_DAILY_COLLECTION";
export const dailyCollectionKey=(clientId:string)=>aiFingerprint({clientId,kind:DAILY_COLLECTION_KIND});
export type DailyTitle={id:string;flow:string;description:string;dueDate:string;status:"OPEN"|"SETTLED"|"UNCONFIRMED";outstandingCents:number|null;checkedAt:string;settledAt:string|null;changedAt:string};
export type DailyCollection={clientId:string;start:string;end:string;readAt:string;sourceIdentity:string;verified:boolean;changesWindowDays:5;titles:DailyTitle[];reading:PilotReading};
export function dailySourceIdentity(connection:{id:string;externalTenantId:string|null;metadata?:unknown;active:boolean;status:string}|null|undefined){return connection?.active&&connection.status==="CONNECTED"?contaAzulAuthorizationIdentity(connection):null;}
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export async function getDailyCollection(organizationId:string,clientId:string){
 const [row]=await prisma.$queryRaw<Array<{result:DailyCollection}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${organizationId} AND kind=${DAILY_COLLECTION_KIND} AND fingerprint=${dailyCollectionKey(clientId)} AND status='READY' AND "expiresAt">NOW()`;
 return row?.result||null;
}
/** Observe current title states without rewriting any historical audit or creating findings. */
export async function prepareDailyCollection(organizationId:string,reading:PilotReading,deadline:number,request:typeof contaAzulRequest=contaAzulRequest):Promise<DailyCollection>{
 const saved=await getDailyCollection(organizationId,reading.clientId),previous=saved?.sourceIdentity===reading.sourceIdentity?saved:null,pending=closingPendingFrom(reading.analysisContext),now=new Date().toISOString(),fiveDaysAgo=Date.now()-5*86400000;
 const titles=new Map<string,DailyTitle>();
 for(const row of pending?.rows||[]){const key=row.flow+":"+row.id,old=previous?.titles.find(t=>t.flow+":"+t.id===key);const status=row.outstandingCents===null?"UNCONFIRMED":"OPEN";
  titles.set(key,{id:row.id,flow:row.flow,description:row.description,dueDate:row.dueDate,status,outstandingCents:row.outstandingCents,checkedAt:now,settledAt:null,changedAt:old?.status===status&&old.outstandingCents===row.outstandingCents?old.changedAt:now});
 }
 for(const old of previous?.titles||[]){const key=old.flow+":"+old.id;if(titles.has(key))continue;
  if(old.status==="SETTLED"){if(Date.parse(old.changedAt)>=fiveDaysAgo)titles.set(key,old);continue;}
  // Absence from the new list is not proof of payment. Check the original title.
  let title:DailyTitle={...old,status:"UNCONFIRMED",checkedAt:old.checkedAt};
  if(deadline-Date.now()>8000){try{
   const detail=record(await request<unknown>(reading.clientId,`/v1/financeiro/parcelas/${encodeURIComponent(old.id)}`,{signal:AbortSignal.timeout(Math.min(15000,Math.max(1,deadline-Date.now())))}));
   if(detail.id!==old.id)throw Error("Título diferente do solicitado.");
   const status=String(detail.status_traduzido||detail.status||"").toUpperCase();
   const open=typeof detail.nao_pago==="number"?Math.round(detail.nao_pago*100):null;
   const settled=(!/PARCIAL|CANCEL|PERDID|RENEGOCI/.test(status)&&/^(RECEBIDO|PAGO|QUITADO|PAID|ACQUITTED)$/.test(status))||(open===0&&typeof detail.pago==="number"&&detail.pago>0);
   const dates=Array.isArray(detail.baixas)?detail.baixas.flatMap(raw=>{const v=record(raw).data_pagamento;return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}/.test(v)?[v.slice(0,10)]:[];}):[];
   title={...old,status:settled?"SETTLED":open!==null&&open>0?"OPEN":"UNCONFIRMED",outstandingCents:settled?0:open,checkedAt:now,settledAt:settled?dates.sort().at(-1)||null:null,changedAt:settled||open!==old.outstandingCents?now:old.changedAt};
  }catch{ /* Keep the last confirmed date; never claim that missing data means settled. */ }}
  titles.set(key,title);
 }
 return {clientId:reading.clientId,start:reading.start,end:reading.end,readAt:reading.readAt,sourceIdentity:reading.sourceIdentity||"",verified:reading.verified,changesWindowDays:5,titles:[...titles.values()],reading};
}
export async function saveDailyCollection(tx:Prisma.TransactionClient,organizationId:string,snapshot:DailyCollection){
 const fingerprint=dailyCollectionKey(snapshot.clientId);
 await tx.$executeRaw`INSERT INTO "HubAIArtifact" ("organizationId",kind,fingerprint,status,result,"leaseUntil","expiresAt") VALUES (${organizationId},${DAILY_COLLECTION_KIND},${fingerprint},'READY',${JSON.stringify(snapshot)}::jsonb,NULL,NOW()+INTERVAL '45 days') ON CONFLICT ("organizationId",kind,fingerprint) DO UPDATE SET status='READY',result=EXCLUDED.result,"leaseUntil"=NULL,"expiresAt"=EXCLUDED."expiresAt","updatedAt"=NOW()`;
}
/** Reuse verified movements; refresh closing obligations. Never replace a historical closing with today's balance. */
export async function dailyPreparedReading(organizationId:string,clientId:string,start:string,end:string,sourceIdentity:string,deadline:number,options:{request?:typeof contaAzulRequest;mcp?:boolean}={}){
 const snapshot=await getDailyCollection(organizationId,clientId),age=snapshot?Date.now()-Date.parse(snapshot.readAt):Infinity;
 const recentStart=new Date(Date.now()-4*86400000).toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"});
 // Recent movements are volatile: audit them live, even if today's daily collection exists.
 if(end>=recentStart)return null;
 const historyStart=new Date(Date.UTC(Number(start.slice(0,4)),Number(start.slice(5,7))-2,1,12)).toISOString().slice(0,10);
 if(options.mcp&&record(snapshot?.reading.analysisContext).transport!=="MCP")return null;
 if(!snapshot||!snapshot.verified||!isExactStatement(snapshot.reading)||!Number.isFinite(age)||age<0||age>24*3600000||snapshot.sourceIdentity!==sourceIdentity||snapshot.end<end||snapshot.reading.history.start>historyStart)return null;
 const entries=snapshot.reading.documentEntries||[];
 const movements=entries.filter(r=>r.kind==="MOVEMENT"&&typeof r.date==="string"&&r.date>=start&&r.date<=end);
 const historyMovements=entries.filter(r=>r.kind==="MOVEMENT"&&typeof r.date==="string"&&r.date>=historyStart&&r.date<start);
 const reading:PilotReading=documentAuditReading(clientId,start,end,{movements,historyMovements},{allowEmpty:true,trustedSource:options.mcp});
 const closingPending=await collectClosingPending(clientId,start,end,{deadline,request:options.request,pageSize:options.mcp?100:undefined,scalable:options.mcp});
 reading.readAt=snapshot.readAt;reading.sourceIdentity=sourceIdentity;reading.hash=aiFingerprint({statement:reading.hash,closingPending:closingPending.rows});
 const proof=record(record(snapshot.reading.analysisContext).sourceProof);
 reading.analysisContext={...reading.analysisContext as object,source:"CONTA_AZUL_MOVEMENTS",transport:record(snapshot.reading.analysisContext).transport,sourceProof:{...proof,rows:movements.length+historyMovements.length},closingPending,movementSnapshotReadAt:snapshot.readAt};
 reading.limitations=[...snapshot.reading.limitations,...closingPending.limitations,"Movimentos reutilizados da coleta diária indicada; pendências de fechamento consultadas novamente. Alterações posteriores à coleta dos movimentos exigem sincronização manual."];
 return reading;
}

export async function attachDailyStatus<T extends {client:{id:string};findings:Array<{evidence?:unknown;flow?:string}>}>(organizationId:string,audits:T[]){
 const clientIds=[...new Set(audits.map(a=>a.client.id))];if(!clientIds.length)return audits;
 const connections=await prisma.contaAzulConnection.findMany({where:{clientId:{in:clientIds},organizationId},select:{clientId:true,id:true,externalTenantId:true,metadata:true,active:true,status:true}});
 const identities=new Map(connections.map(c=>[c.clientId,dailySourceIdentity(c)]));
 const rows=await prisma.$queryRaw<Array<{clientId:string;identity:string;titles:DailyTitle[]}>>`SELECT result->>'clientId' AS "clientId",result->>'sourceIdentity' AS identity,result->'titles' AS titles FROM "HubAIArtifact" WHERE "organizationId"=${organizationId} AND kind=${DAILY_COLLECTION_KIND} AND status='READY' AND "expiresAt">NOW() AND result->>'clientId'=ANY(${clientIds}::text[])`;
 const byClient=new Map(rows.filter(r=>!!identities.get(r.clientId)&&identities.get(r.clientId)===r.identity).map(r=>[r.clientId,new Map((r.titles||[]).map(t=>[t.flow+":"+t.id,t]))]));
 return audits.map(a=>({...a,findings:a.findings.map(f=>{const evidence=Array.isArray(f.evidence)?f.evidence:[],id=evidence.find(v=>v?.label==="Título no Conta Azul")?.value;const title=typeof id==="string"?byClient.get(a.client.id)?.get(f.flow+":"+id):null;return {...f,...(title?{currentStatus:{status:title.status,checkedAt:title.checkedAt,settledAt:title.settledAt}}:{})};})}));
}
