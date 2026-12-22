import {claudePublicConfig} from "@/modules/api-usage/provider-config";
import {openAISharedBudget} from "@/modules/api-usage/budget";
import {NextResponse} from "next/server";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {apiUsageMember} from "@/modules/api-usage/access";
import {aiProviderPolicy} from "@/modules/api-usage/server";
import {AI_FEATURES,AI_PROVIDERS,DEFAULT_AI_MODEL,COMPLIMENTARY_QUOTAS,QUOTA_MARGIN,HUB_DAILY_TOKEN_LIMIT,complimentaryDayRange,aiDay,aiDayRange} from "@/modules/api-usage/model";
const numeric=(value:unknown)=>value===null||value===undefined?null:Number(value||0);
export async function GET(request:Request){
 const member=await apiUsageMember();if(!member)return NextResponse.json({error:"Sem permissão para gerenciar APIs de IA."},{status:403});
 const params=new URL(request.url).searchParams,day=params.get("day")||aiDay(),feature=params.get("feature")||"",page=Math.max(1,Math.min(1000,Math.floor(Number(params.get("page")||1)||1)));
 if(feature&&!(feature in AI_FEATURES))return NextResponse.json({error:"Funcionalidade inválida."},{status:400});
 let range;try{range=aiDayRange(day);}catch{return NextResponse.json({error:"Selecione uma data válida."},{status:400});}
 const org=member.organizationId,freeRange=complimentaryDayRange(),paidRange=aiDayRange(aiDay());
 try{
 const [policy,groups,history,latest,legacy,budgetRows,claude]=await Promise.all([
 aiProviderPolicy(org),
 prisma.$queryRaw<Array<Record<string,unknown>>>`SELECT provider,feature,model,"billingRoute",COUNT(*)::int AS requests,COUNT(*) FILTER (WHERE state='FAILED' OR state='NETWORK_ERROR')::int AS errors,COUNT(*) FILTER (WHERE state='PENDING')::int AS pending,SUM("inputTokens")::text AS "inputTokens",SUM("outputTokens")::text AS "outputTokens",SUM("cachedInputTokens")::text AS "cachedInputTokens",SUM("audioSeconds")::text AS "audioSeconds",SUM("standardCostUSD")::text AS "standardCostUSD" FROM "HubAIRequest" WHERE "organizationId"=${org} AND "startedAt">=${range.start} AND "startedAt"<${range.end} GROUP BY provider,feature,model,"billingRoute" ORDER BY requests DESC`,
 prisma.$queryRaw<Array<Record<string,unknown>>>`SELECT id,provider,feature,model,endpoint,"billingRoute",state,"httpStatus","requestId","startedAt","durationMs","standardCostUSD"::text AS "standardCostUSD","inputTokens"::text AS "inputTokens","outputTokens"::text AS "outputTokens","cachedInputTokens"::text AS "cachedInputTokens" FROM "HubAIRequest" WHERE "organizationId"=${org} AND "startedAt">=${range.start} AND "startedAt"<${range.end} AND (${feature}='' OR feature=${feature}) ORDER BY "startedAt" DESC,id DESC LIMIT 51 OFFSET ${(page-1)*50}`,
 prisma.$queryRaw<Array<{limits:unknown;startedAt:Date;model:string|null;feature:string}>>`SELECT limits,"startedAt",model,feature FROM "HubAIRequest" WHERE "organizationId"=${org} AND provider='OPENAI' AND limits<>'{}'::jsonb ORDER BY "startedAt" DESC LIMIT 1`,
 prisma.$queryRaw<Array<Record<string,unknown>>>`SELECT COALESCE(SUM((m.metadata->'openAiUsage'->>'requests')::int),0)::int AS requests,SUM((m.metadata->'openAiUsage'->>'inputTokens')::bigint)::text AS "inputTokens",SUM((m.metadata->'openAiUsage'->>'outputTokens')::bigint)::text AS "outputTokens" FROM "AssistantMessage" m JOIN "AssistantConversation" c ON c.id=m."conversationId" WHERE c."organizationId"=${org} AND m.role='ASSISTANT' AND m."createdAt">=${range.start} AND m."createdAt"<${range.end} AND m.metadata?'openAiUsage' AND COALESCE(m.metadata->>'centralUsageTracked','false')<>'true'`,
 openAISharedBudget(prisma),claudePublicConfig(org)
 ]);
 const normalize=(row:Record<string,unknown>):Record<string,unknown>&{inputTokens:number|null;outputTokens:number|null;cachedInputTokens:number|null;audioSeconds:number|null}=>({...row,inputTokens:numeric(row.inputTokens),outputTokens:numeric(row.outputTokens),cachedInputTokens:numeric(row.cachedInputTokens),audioSeconds:numeric(row.audioSeconds),standardCostUSD:numeric(row.standardCostUSD)});
 const usage=groups.map(normalize),prior=legacy[0]?normalize(legacy[0]):null;
 const used=usage.filter(row=>row.feature!=="CONNECTION_CHECK").reduce((sum,row)=>sum+Number(row.requests||0),0);
 return NextResponse.json({day,page,history:history.slice(0,50).map(normalize),hasMore:history.length>50,groups:usage,legacy:prior,
  budget:{asOf:new Date().toISOString(),resetAt:freeRange.end.toISOString(),paidResetAt:paidRange.end.toISOString(),primaryModel:policy.complimentaryModel||"",secondaryModel:DEFAULT_AI_MODEL,quota:COMPLIMENTARY_QUOTAS,margin:QUOTA_MARGIN,dailyTokenLimit:HUB_DAILY_TOKEN_LIMIT,totalUsed:budgetRows.totalTokens,largeUsed:budgetRows.LARGE,smallUsed:budgetRows.SMALL,paidUsedUSD:budgetRows.paidUSD},policy,claude,providers:AI_PROVIDERS.map(row=>({...row,configured:row.id==="OPENAI"?Boolean(process.env.OPENAI_API_KEY?.trim()):row.id==="ANTHROPIC"&&claude.configured,enabled:row.id==="OPENAI"?policy.enabled:row.id==="ANTHROPIC"&&claude.enabled})),
  activeProvider:!policy.enabled?null:policy.selectedProvider==="ANTHROPIC"?(claude.configured&&claude.enabled?"ANTHROPIC":null):process.env.OPENAI_API_KEY?.trim()?"OPENAI":null,
  availableInternalRequests:Math.max(0,policy.dailyRequestLimit-used-Number(prior?.requests||0)),latestLimits:latest[0]||null,
  notice:"Registros novos representam chamadas reais instrumentadas no Hub. Dados anteriores disponíveis abrangem somente o consumo que a Assistente já registrava. Cotas do provedor podem incluir outras aplicações; o saldo financeiro não é inferido por limites de requisições."
 },{headers:{"Cache-Control":"private, no-store"}});
 }catch{return NextResponse.json({error:"Não foi possível consultar o consumo. Confira a instalação do painel de APIs."},{status:503});}
}
const input=z.object({complimentaryEnabled:z.boolean().default(false),paidFallbackEnabled:z.boolean().default(false),dailyPaidTextLimitUSD:z.coerce.number().min(0).max(1000).default(0.25),disabledFeatures:z.array(z.string().refine(value=>value in AI_FEATURES)).max(Object.keys(AI_FEATURES).length).default([]),provider:z.literal("OPENAI"),enabled:z.boolean(),model:z.literal(DEFAULT_AI_MODEL),dailyRequestLimit:z.number().int().min(1).max(100000),fallbackToInternal:z.boolean(),automaticSwitch:z.literal(false),revision:z.number().int().min(0)}).strict();
export async function PUT(request:Request){
 const member=await apiUsageMember();if(!member)return NextResponse.json({error:"Sem permissão para gerenciar APIs de IA."},{status:403});
 const parsed=input.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"Confira o limite e a configuração do provedor. Alternativas ainda não estão conectadas."},{status:400});
 const data=parsed.data,org=member.organizationId;
 if(data.paidFallbackEnabled&&data.dailyPaidTextLimitUSD<=0)return NextResponse.json({error:"Defina um teto diário maior que zero antes de liberar créditos pagos."},{status:400});
 try{
 const result=await prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"ai-provider:"+org}))`;
  const [current]=await tx.$queryRaw<Array<{revision:number}>>`SELECT revision FROM "HubAIProvider" WHERE "organizationId"=${org} AND provider='OPENAI' FOR UPDATE`;
  if((current?.revision||0)!==data.revision)return false;
  if(current)await tx.$executeRaw`UPDATE "HubAIProvider" SET enabled=${data.enabled},model=${data.model},"dailyRequestLimit"=${data.dailyRequestLimit},"fallbackToInternal"=${data.fallbackToInternal},"automaticSwitch"=false,"complimentaryEnabled"=${data.complimentaryEnabled},"paidFallbackEnabled"=${data.paidFallbackEnabled},"dailyPaidTextLimitUSD"=${data.dailyPaidTextLimitUSD},"disabledFeatures"=${JSON.stringify(data.disabledFeatures)}::jsonb,"offerConfirmedAt"=CASE WHEN ${data.complimentaryEnabled} THEN COALESCE("offerConfirmedAt",CURRENT_TIMESTAMP) ELSE NULL END,revision=revision+1,"updatedById"=${member.userId},"updatedAt"=CURRENT_TIMESTAMP WHERE "organizationId"=${org} AND provider='OPENAI'`;
  else await tx.$executeRaw`INSERT INTO "HubAIProvider" ("organizationId",provider,enabled,model,"dailyRequestLimit","fallbackToInternal","updatedById","complimentaryEnabled","paidFallbackEnabled","dailyPaidTextLimitUSD","disabledFeatures","offerConfirmedAt") VALUES (${org},'OPENAI',${data.enabled},${data.model},${data.dailyRequestLimit},${data.fallbackToInternal},${member.userId},${data.complimentaryEnabled},${data.paidFallbackEnabled},${data.dailyPaidTextLimitUSD},${JSON.stringify(data.disabledFeatures)}::jsonb,CASE WHEN ${data.complimentaryEnabled} THEN CURRENT_TIMESTAMP ELSE NULL END)`;
  await tx.auditLog.create({data:{userId:member.userId,action:"AI_PROVIDER_CONFIGURED",entity:"Organization",entityId:org,afterData:{provider:"OPENAI",enabled:data.enabled,model:data.model,dailyRequestLimit:data.dailyRequestLimit,fallbackToInternal:data.fallbackToInternal,complimentaryEnabled:data.complimentaryEnabled,paidFallbackEnabled:data.paidFallbackEnabled,dailyPaidTextLimitUSD:data.dailyPaidTextLimitUSD,disabledFeatures:data.disabledFeatures}}});return true;
 });
 return result?NextResponse.json({ok:true,policy:await aiProviderPolicy(org)}):NextResponse.json({error:"A configuração mudou em outra tela. Atualize antes de salvar."},{status:409});
 }catch{return NextResponse.json({error:"Não foi possível salvar a configuração."},{status:503});}
}
