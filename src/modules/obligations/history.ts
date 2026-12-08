import 'server-only';
import {prisma} from '@/lib/prisma';
import {apiItems} from '@/modules/conta-azul/financial-export';
import {contaAzulRequest} from '@/modules/purchase-invoices/server/conta-azul';
import {identifyMonthlyTaxes} from './model';
import {saveObligationTemplate} from './server';
import {requireObligationClient,ObligationError,type ObligationMember} from './access';
export async function discoverClientObligations(member:ObligationMember,clientId:string){
const client=await requireObligationClient(member,clientId,true),now=new Date(),end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)).toISOString().slice(0,10),start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-4,1)).toISOString().slice(0,10);
 const items:Array<{description:string;dueDate:string}>=[];let complete=false;
 for(let page=1;page<=5;page++){const params=new URLSearchParams({pagina:String(page),tamanho_pagina:'1000',data_vencimento_de:start,data_vencimento_ate:end}),response=await contaAzulRequest<unknown>(client.id,'/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?'+params,{signal:AbortSignal.timeout(15000)}),rows=apiItems(response);
  for(const row of rows)items.push({description:String(row.descricao||row.description||''),dueDate:String(row.data_vencimento||row.due_date||'').slice(0,10)});
  if(rows.length<1000){complete=true;break;}
 }
 if(!complete)throw new ObligationError('O histórico excedeu 5.000 títulos. Nenhuma configuração foi alterada; refine o período.',422);
 const identified=identifyMonthlyTaxes(items),saved=await prisma.$queryRaw<Array<{kind:string}>>`SELECT kind FROM "HubObligationTemplate" WHERE "organizationId"=${member.organizationId} AND "clientId"=${client.id}`;
 let added=0;for(const item of identified){if(saved.some(row=>row.kind===item.kind))continue;await saveObligationTemplate(member,client.id,{kind:item.kind,title:item.title,category:'TAX',rule:item.rule,responsibleId:client.payableResponsibleId,active:true,source:'CA_HISTORICO'},0);added++;}
return {added,identified:identified.map(row=>({kind:row.kind,months:row.months})),period:{start,end}};
}
export async function processObligationDiscovery(now=new Date()){
const candidates=await prisma.client.findMany({where:{active:true,contaAzulConnection:{active:true,status:'CONNECTED'}},select:{id:true,organizationId:true},orderBy:{id:'asc'},take:2000});
if(!candidates.length)return;
const keys=candidates.map(client=>'fiscal-discovery:'+client.organizationId+':'+client.id),states=await prisma.managementSyncState.findMany({where:{id:{in:keys}},select:{id:true,lastFinishedAt:true,lastStartedAt:true,leaseUntil:true}});
for(const client of candidates){const id='fiscal-discovery:'+client.organizationId+':'+client.id,state=states.find(row=>row.id===id);if(state?.leaseUntil&&state.leaseUntil>now||state?.lastFinishedAt&&+now-+state.lastFinishedAt<30*86400000||state?.lastStartedAt&&+now-+state.lastStartedAt<86400000)continue;
 const actor=await prisma.organizationMember.findFirst({where:{organizationId:client.organizationId,role:'MASTER',active:true},select:{userId:true,organizationId:true,role:true,user:{select:{name:true,email:true}}}});if(!actor)continue;
 await prisma.managementSyncState.upsert({where:{id},create:{id,origin:'CA_FISCAL_HISTORY'},update:{}});
 const lease=await prisma.managementSyncState.updateMany({where:{id,OR:[{leaseUntil:null},{leaseUntil:{lt:now}}],AND:[{OR:[{lastStartedAt:null},{lastStartedAt:{lt:new Date(+now-86400000)}}]}]},data:{leaseUntil:new Date(+now+120000),lastStartedAt:now}});if(!lease.count)continue;
 try{const result=await discoverClientObligations({...actor,canEdit:true},client.id);await prisma.managementSyncState.update({where:{id},data:{lastFinishedAt:new Date(),leaseUntil:null,processed:result.added,lastError:null}});}catch{await prisma.managementSyncState.update({where:{id},data:{leaseUntil:null,failed:{increment:1},lastError:'Não foi possível identificar obrigações no histórico. Nova tentativa em 24 horas.'}});}break;
}
}
