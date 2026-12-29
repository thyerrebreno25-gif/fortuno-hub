import "server-only";
import {prisma} from "@/lib/prisma";
import {defaultObligations,obligationDue,OBLIGATION_START_MONTH,type ObligationRow,type ObligationTemplate} from "@/modules/obligations/model";
import {auditTaxReview,type ExpectedAuditTax,type AuditTaxTitle} from "../tax-review";
import {createAuditMcpSource} from "./mcp-source";
import {namespacedMcpMemo,type McpReadMemo} from "../mcp-checkpoint-model";
type Row=Record<string,unknown>;
const object=(v:unknown):Row=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
export async function readMcpTaxReview(organizationId:string,client:{id:string;document:string},start:string,end:string,deadline:number,memo:McpReadMemo){
 const cached=memo.get("stage:taxes");if(cached.found)return cached.value as ReturnType<typeof auditTaxReview>&{coverage:string};
 if(end.slice(0,7)<OBLIGATION_START_MONTH)return {...auditTaxReview([],[],start,end),coverage:"O controle de obrigações do Hub começa em janeiro de 2027. Não foram presumidos impostos ausentes em meses anteriores."};
 const [rows,templates,notion]=await Promise.all([
  prisma.$queryRaw<ObligationRow[]>`SELECT * FROM "HubObligation" WHERE "organizationId"=${organizationId} AND "clientId"=${client.id} AND month>=${start.slice(0,7)} AND month<=${end.slice(0,7)}`,
  prisma.$queryRaw<Array<{kind:string;data:ObligationTemplate}>>`SELECT kind,data FROM "HubObligationTemplate" WHERE "organizationId"=${organizationId} AND "clientId"=${client.id}`,
  prisma.notionConnection.findUnique({where:{organizationId},select:{clientSyncState:true}})
 ]);
 const regime=String(object(object(notion?.clientSyncState)[client.id]).taxRegime||""),rules=new Map(defaultObligations(regime,null).map(r=>[r.kind,r]));for(const t of templates)rules.set(t.kind,t.data);
 const expected:ExpectedAuditTax[]=[];
 for(let month=start.slice(0,7);month<=end.slice(0,7);){
  if(month>=OBLIGATION_START_MONTH)for(const [kind,rule]of rules){if(!rule.active||rule.category!=="TAX")continue;const actual=rows.find(r=>r.month===month&&r.kind===kind),dueDate=actual?.dueDate||obligationDue(month,rule.rule);if(dueDate)expected.push({id:actual?.id||`${client.id}:${month}:${kind}`,kind,title:rule.title,dueDate,status:actual?.status||"PENDING",documentCount:Array.isArray(actual?.documents)?actual.documents.length:0});}
  const next=new Date(month+"-01T12:00:00Z");next.setUTCMonth(next.getUTCMonth()+1);month=next.toISOString().slice(0,7);
 }
 if(!expected.some(e=>e.dueDate>=start&&e.dueDate<=end&&e.status!=="DISREGARDED"))return {...auditTaxReview([],[],start,end),coverage:"Não há obrigações tributárias cadastradas para cruzamento neste período. A ausência de cadastro não foi tratada como ausência de imposto."};
 const source=await createAuditMcpSource(client.id,client.document,deadline,namespacedMcpMemo(memo,"taxes")),titles:AuditTaxTitle[]=[],seen=new Set<string>();let total:number|null=null;
 for(let page=1;page<=100000;page++){
  const root=object(await source.request(client.id,"/v1/financeiro/contas-a-pagar?"+new URLSearchParams({data_vencimento_de:start,data_vencimento_ate:end,pagina:String(page),tamanho_pagina:"100"})));
  if(!Array.isArray(root.itens)||!Number.isInteger(root.itens_totais)||Number(root.itens_totais)<0||total!==null&&total!==root.itens_totais)throw Error("A lista integral de impostos e pagamentos não foi confirmada.");total=Number(root.itens_totais);
  for(const raw of root.itens){const r=object(raw);if(typeof r.id!=="string"||seen.has(r.id)||typeof r.descricao!=="string"||typeof r.data_vencimento!=="string"||typeof r.pago!=="number"||typeof r.nao_pago!=="number")throw Error("Título sem dados confirmados para cruzar impostos.");seen.add(r.id);titles.push({id:r.id,description:r.descricao,dueDate:r.data_vencimento.slice(0,10),paid:r.pago,outstanding:r.nao_pago});}
  if(titles.length===total){const result={...auditTaxReview(expected,titles,start,end),coverage:"Obrigações tributárias cadastradas no Hub cruzadas com a lista integral do MCP por vencimento."};await memo.set("stage:taxes",result);return result;}
  if(!root.itens.length||titles.length>total)throw Error("Lista tributária incompleta.");
 }throw Error("A leitura das obrigações tributárias não terminou.");
}
