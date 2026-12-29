import {Prisma} from "@/generated/prisma/client";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {apiUsageMember} from "@/modules/api-usage/access";
import {operationClientTeam} from "@/modules/operations/teams";
import {contaAzulAuthorizationIdentity} from "@/modules/conta-azul/authorization-identity";
import {ContaAzulRateLimitError} from "@/modules/purchase-invoices/server/conta-azul-throttle";
import {connectContaAzulMcp} from "@/modules/conta-azul/mcp";
import {McpUsageBlocked,withContaAzulUsage} from "@/modules/conta-azul/usage";
import {caUsageDay,caUsageRange,defaultMcpPolicy,CA_LIMITS,type McpClientPolicy} from "@/modules/conta-azul/usage-model";
export const runtime="nodejs";
export const maxDuration=60;
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const selection={id:true,name:true,document:true,notionSquad:true,serviceSquad:true,contaAzulConnection:{select:{id:true,active:true,status:true,externalTenantId:true,metadata:true}}} as const;
type Policy=McpClientPolicy&{clientId:string;lastCheckedAt:Date|null;checkState:string|null;checkedIdentity:string|null;toolCount:number|null;updatedAt:Date};
type Count={clientId:string;transport:string;calls:number;failed:number;limited:number;pending:number};
const policySchema=z.object({clientId:z.string().min(1),enabled:z.boolean(),dailyLimit:z.number().int().min(1).max(1000000).nullable(),planName:z.string().trim().max(120).nullable(),billingStatus:z.enum(["UNKNOWN","INCLUDED","CUSTOM"]),billingNote:z.string().trim().max(400).nullable(),revision:z.number().int().min(0)}).strict();
async function allowedClient(organizationId:string,clientId:string){return prisma.client.findFirst({where:{id:clientId,organizationId,active:true},select:selection});}
export async function GET(request:Request){
 const member=await apiUsageMember();if(!member)return json({error:"Acesso restrito à administração."},403);
 const url=new URL(request.url),day=url.searchParams.get("day")||caUsageDay();let range;try{range=caUsageRange(day);}catch{return json({error:"Data inválida."},400);}
 const clientId=url.searchParams.get("clientId")||null,transport=url.searchParams.get("transport")||"ALL",feature=url.searchParams.get("feature")||null,page=Math.max(1,Math.min(10000,Number(url.searchParams.get("page"))||1));
 if(!["ALL","MCP","API"].includes(transport)||!Number.isInteger(page))return json({error:"Filtro inválido."},400);
 if(clientId&&!await allowedClient(member.organizationId,clientId))return json({error:"Cliente não encontrado."},404);
 try{
 const org=member.organizationId,today=caUsageRange(caUsageDay()),now=new Date(),second=new Date(+now-1000),minute=new Date(+now-60000),week=new Date(+range.start-6*86400000);
 const clauses=Prisma.sql`"organizationId"=${org} AND "startedAt">=${range.start} AND "startedAt"<${range.end} ${clientId?Prisma.sql`AND "clientId"=${clientId}`:Prisma.empty} ${transport!=="ALL"?Prisma.sql`AND transport=${transport}`:Prisma.empty} ${feature?Prisma.sql`AND feature=${feature}`:Prisma.empty}`;
 const [clients,policies,counts,todayCounts,windows,history,total,trend,first,features]=await Promise.all([
  prisma.client.findMany({where:{organizationId:org,active:true},select:selection,orderBy:{name:"asc"}}),
  prisma.$queryRaw<Policy[]>`SELECT * FROM "ContaAzulMcpPolicy" WHERE "organizationId"=${org}`,
  prisma.$queryRaw<Count[]>`SELECT "clientId",transport,COUNT(*)::int calls,COUNT(*) FILTER(WHERE state IN ('HTTP_ERROR','NETWORK_ERROR','TOOL_ERROR'))::int failed,COUNT(*) FILTER(WHERE "httpStatus"=429)::int limited,COUNT(*) FILTER(WHERE state='PENDING')::int pending FROM "ContaAzulCallLog" WHERE "organizationId"=${org} AND "startedAt">=${range.start} AND "startedAt"<${range.end} GROUP BY "clientId",transport`,
  prisma.$queryRaw<Array<{clientId:string;calls:number}>>`SELECT "clientId",COUNT(*)::int calls FROM "ContaAzulCallLog" WHERE "organizationId"=${org} AND transport='MCP' AND "startedAt">=${today.start} AND "startedAt"<${today.end} GROUP BY "clientId"`,
  prisma.$queryRaw<Array<{tenantKey:string;second:number;minute:number}>>`SELECT "tenantKey",COUNT(*) FILTER(WHERE "startedAt">=${second})::int AS "second",COUNT(*)::int AS "minute" FROM "ContaAzulCallLog" WHERE "organizationId"=${org} AND "startedAt">=${minute} GROUP BY "tenantKey"`,
  prisma.$queryRaw<Array<{id:string;clientId:string;transport:string;operation:string;feature:string;state:string;httpStatus:number|null;startedAt:Date;durationMs:number|null;limits:Record<string,string>}>>(Prisma.sql`SELECT id,"clientId",transport,operation,feature,state,"httpStatus","startedAt","durationMs",limits FROM "ContaAzulCallLog" WHERE ${clauses} ORDER BY "startedAt" DESC,id DESC LIMIT 50 OFFSET ${(page-1)*50}`),
  prisma.$queryRaw<Array<{count:number}>>(Prisma.sql`SELECT COUNT(*)::int count FROM "ContaAzulCallLog" WHERE ${clauses}`),
  prisma.$queryRaw<Array<{day:string;transport:string;calls:number}>>`SELECT to_char("startedAt" AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS "day",transport,COUNT(*)::int calls FROM "ContaAzulCallLog" WHERE "organizationId"=${org} AND "startedAt">=${week} AND "startedAt"<${range.end} GROUP BY "day",transport ORDER BY "day"`,
  prisma.$queryRaw<Array<{at:Date|null}>>`SELECT MIN("startedAt") AS "at" FROM "ContaAzulCallLog" WHERE "organizationId"=${org}`,
  prisma.$queryRaw<Array<{feature:string;calls:number}>>`SELECT feature,COUNT(*)::int calls FROM "ContaAzulCallLog" WHERE "organizationId"=${org} AND "startedAt">=${range.start} AND "startedAt"<${range.end} GROUP BY feature ORDER BY calls DESC`
 ]);
 const keys=clients.flatMap(c=>c.contaAzulConnection?[c.contaAzulConnection.externalTenantId||c.contaAzulConnection.id]:[]);
 const cooldowns=keys.length?await prisma.$queryRaw<Array<{tenantKey:string;providerRetryAt:Date|null}>>(Prisma.sql`SELECT "tenantKey","providerRetryAt" FROM "ContaAzulRequestThrottle" WHERE "tenantKey" IN (${Prisma.join(keys)}) AND "providerRetryAt">${now}`):[];
 return json({day,today:caUsageDay(),asOf:now,limits:CA_LIMITS,startedAt:first[0]?.at||null,clients:clients.map(c=>{
  const connection=c.contaAzulConnection,policy=policies.find(p=>p.clientId===c.id),key=connection?.externalTenantId||connection?.id,win=windows.find(w=>w.tenantKey===key);
  return {id:c.id,name:c.name,document:c.document,team:operationClientTeam(c),connected:!!connection?.active&&connection.status==="CONNECTED",policy:policy?{enabled:policy.enabled,dailyLimit:policy.dailyLimit,planName:policy.planName,billingStatus:policy.billingStatus,billingNote:policy.billingNote,revision:policy.revision}:defaultMcpPolicy,policyUpdatedAt:policy?.updatedAt||null,checkedAt:policy?.lastCheckedAt||null,checkState:policy?.checkedIdentity&&connection&&policy.checkedIdentity===contaAzulAuthorizationIdentity(connection)?policy.checkState:null,toolCount:policy?.toolCount||null,counts:counts.filter(n=>n.clientId===c.id),mcpToday:todayCounts.find(n=>n.clientId===c.id)?.calls||0,window:{second:win?.second||0,minute:win?.minute||0},retryAt:cooldowns.find(w=>w.tenantKey===key)?.providerRetryAt||null};
 }),history,total:total[0]?.count||0,page,trend,features});
 }catch{ return json({error:"Não foi possível consultar o controle do MCP. Tente novamente."},503);}
}
export async function PATCH(request:Request){
 const member=await apiUsageMember();if(!member)return json({error:"Acesso restrito à administração."},403);
 const parsed=policySchema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return json({error:"Confira os dados do limite e do plano."},400);
 const p=parsed.data,org=member.organizationId;if(!await allowedClient(org,p.clientId))return json({error:"Cliente não encontrado."},404);
 try{const saved=await prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"ca-mcp-budget:"+org+":"+p.clientId}))`;
  const [current]=await tx.$queryRaw<Array<{revision:number}>>`SELECT revision FROM "ContaAzulMcpPolicy" WHERE "organizationId"=${org} AND "clientId"=${p.clientId} FOR UPDATE`;
  if((current?.revision||0)!==p.revision)return false;
  await tx.$executeRaw`INSERT INTO "ContaAzulMcpPolicy" ("organizationId","clientId",enabled,"dailyLimit","planName","billingStatus","billingNote",revision,"updatedById") VALUES (${org},${p.clientId},${p.enabled},${p.dailyLimit},${p.planName||null},${p.billingStatus},${p.billingNote||null},1,${member.userId}) ON CONFLICT ("organizationId","clientId") DO UPDATE SET enabled=EXCLUDED.enabled,"dailyLimit"=EXCLUDED."dailyLimit","planName"=EXCLUDED."planName","billingStatus"=EXCLUDED."billingStatus","billingNote"=EXCLUDED."billingNote",revision="ContaAzulMcpPolicy".revision+1,"updatedById"=EXCLUDED."updatedById","updatedAt"=NOW()`;
  return true;
 });return saved?json({saved:true}):json({error:"Outra pessoa alterou este controle. Atualize o painel e tente novamente."},409);
 }catch{return json({error:"Não foi possível salvar. O controle anterior foi preservado."},503);}
}
export async function POST(request:Request){
 const member=await apiUsageMember();if(!member)return json({error:"Acesso restrito à administração."},403);
 const parsed=z.object({clientId:z.string().min(1)}).strict().safeParse(await request.json().catch(()=>null));if(!parsed.success)return json({error:"Informe o cliente."},400);
 const client=await allowedClient(member.organizationId,parsed.data.clientId);if(!client)return json({error:"Cliente não encontrado."},404);
 const current=client.contaAzulConnection;if(!current?.active||current.status!=="CONNECTED")return json({error:"Reconecte primeiro a conta deste cliente."},409);
 const identity=contaAzulAuthorizationIdentity(current),expected=client.document?.replace(/\D/g,"");if(!expected||expected.length!==14)return json({error:"Confira o CNPJ do cadastro antes de validar a conexão."},409);
 try{
  const result=await withContaAzulUsage("CONNECTION_CHECK",async()=>{
   const connection=await connectContaAzulMcp(client.id),company=await connection.call("obterEmpresaDaContaConectada",{});
   const row=company&&typeof company==="object"&&!Array.isArray(company)?company as Record<string,unknown>:{};
   if(String(row.documento||"").replace(/\D/g,"")!==expected)throw Error("CNPJ da conexão não confere.");
   const latest=await allowedClient(member.organizationId,client.id);if(!latest?.contaAzulConnection?.active||latest.contaAzulConnection.status!=="CONNECTED"||contaAzulAuthorizationIdentity(latest.contaAzulConnection)!==identity)throw Error("Autorização alterada.");
   return {tools:connection.tools.length};
  });
  await prisma.$executeRaw`INSERT INTO "ContaAzulMcpPolicy" ("organizationId","clientId","lastCheckedAt","checkState","checkedIdentity","toolCount") VALUES (${member.organizationId},${client.id},NOW(),'CONNECTED',${identity},${result.tools}) ON CONFLICT ("organizationId","clientId") DO UPDATE SET "lastCheckedAt"=NOW(),"checkState"='CONNECTED',"checkedIdentity"=${identity},"toolCount"=${result.tools}`;
  return json({connected:true,tools:result.tools,message:"Conexão MCP e CNPJ conferidos. A leitura financeira completa continua sendo validada na auditoria."});
 }catch(error){
  if(error instanceof McpUsageBlocked)return json({error:error.message,code:error.code},error.status);
  if(error instanceof ContaAzulRateLimitError)return json({error:error.message,code:error.code,retryAt:error.retryAt.toISOString()},error.status);
  await prisma.$executeRaw`INSERT INTO "ContaAzulMcpPolicy" ("organizationId","clientId","lastCheckedAt","checkState","checkedIdentity") VALUES (${member.organizationId},${client.id},NOW(),'FAILED',${identity}) ON CONFLICT ("organizationId","clientId") DO UPDATE SET "lastCheckedAt"=NOW(),"checkState"='FAILED',"checkedIdentity"=${identity}`;
  return json({error:"Não foi possível validar a conexão e o CNPJ. Confira a autorização e o histórico de chamadas; uma limitação temporária também pode impedir esta conferência."},502);
 }
}
