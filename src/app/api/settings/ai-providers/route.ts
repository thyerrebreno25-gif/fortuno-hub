import {NextResponse} from "next/server";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {apiUsageMember} from "@/modules/api-usage/access";
import {claudeConfig,claudeHeaders,claudeKey,claudePublicConfig,selectedTextProvider} from "@/modules/api-usage/provider-config";
import {CLAUDE_MODELS,DEFAULT_CLAUDE_MODEL} from "@/modules/api-usage/claude-model";
import {encryptIntegrationSecret} from "@/modules/purchase-invoices/server/crypto";
import {DEFAULT_AI_MODEL} from "@/modules/api-usage/model";
const headers={"Cache-Control":"private, no-store"};
class ConfigurationError extends Error{constructor(message:string,readonly status=400){super(message);}}
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("CONNECT"),key:z.string().trim().min(10).max(2000).optional(),workspaceId:z.string().trim().max(100).regex(/^[a-zA-Z0-9_-]*$/).default(""),revision:z.number().int().min(0)}).strict(),
 z.object({action:z.literal("CONFIGURE"),enabled:z.boolean(),model:z.string().max(120),dailyLimitUSD:z.number().min(0).max(1000),revision:z.number().int().min(0)}).strict(),
 z.object({action:z.literal("SELECT"),provider:z.enum(["OPENAI","ANTHROPIC"]),revision:z.number().int().min(0)}).strict(),
]);
async function state(org:string){const [claude,selected]=await Promise.all([claudePublicConfig(org),selectedTextProvider(org)]);const [row]=await prisma.$queryRaw<Array<{revision:number}>>`SELECT revision FROM "HubAIProvider" WHERE "organizationId"=${org} AND provider='OPENAI'`;return {claude,selected,revision:row?.revision||0};}
export async function GET(){const member=await apiUsageMember();if(!member)return NextResponse.json({error:"Sem permissão para gerenciar provedores."},{status:403,headers});try{return NextResponse.json(await state(member.organizationId),{headers});}catch{return NextResponse.json({error:"Não foi possível consultar os provedores de IA."},{status:503,headers});}}
export async function POST(request:Request){
 const member=await apiUsageMember();if(!member)return NextResponse.json({error:"Sem permissão para gerenciar provedores."},{status:403,headers});
 const body=input.safeParse(await request.json().catch(()=>null));if(!body.success)return NextResponse.json({error:"Confira a chave, o modelo e o limite do provedor."},{status:400,headers});
 const data=body.data,org=member.organizationId;
 try{
  let encrypted:string|null=null,models:string[]=[];
  if(data.action==="CONNECT"){
   const config=await claudeConfig(org),key=data.key||claudeKey(config);if(!key)throw new ConfigurationError("Informe a chave de API do Claude.");
   const response=await fetch("https://api.anthropic.com/v1/models?limit=1000",{headers:claudeHeaders(key,data.workspaceId),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)}),result=await response.json().catch(()=>({}));
   if(!response.ok)throw new ConfigurationError(response.status===401||response.status===403?"A chave ou o workspace não foi aceito pelo Claude. Confira os dados no console da Anthropic.":"Não foi possível validar a conexão com o Claude. Tente novamente após conferir o provedor.",response.status===429?429:400);
   if(!Array.isArray(result.data)||result.has_more)throw new ConfigurationError("O Claude não confirmou o catálogo completo de modelos.");
   models=CLAUDE_MODELS.filter(m=>result.data.some((r:{id?:string})=>r.id===m.id)).map(m=>m.id);if(!models.length)throw new ConfigurationError("Nenhum modelo compatível do Hub foi confirmado para esta chave. Confira os modelos liberados no Claude.");
   encrypted=encryptIntegrationSecret(key);
  }
  await prisma.$transaction(async tx=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"ai-provider:"+org}))`;
   const provider=data.action==="SELECT"?"OPENAI":"ANTHROPIC";
   const [current]=await tx.$queryRaw<Array<{revision:number;model:string;modelAvailability:string[]}>>`SELECT revision,model,"modelAvailability" FROM "HubAIProvider" WHERE "organizationId"=${org} AND provider=${provider} FOR UPDATE`;
   if((current?.revision||0)!==data.revision)throw new ConfigurationError("A configuração mudou em outra tela. Atualize antes de salvar.",409);
   if(data.action==="CONNECT"){
    const model=current?.model&&models.includes(current.model)?current.model:models.includes(DEFAULT_CLAUDE_MODEL)?DEFAULT_CLAUDE_MODEL:models[0];
    await tx.$executeRaw`INSERT INTO "HubAIProvider" ("organizationId",provider,enabled,model,"encryptedApiKey","workspaceId","modelAvailability","modelsCheckedAt","dailyPaidTextLimitUSD","updatedById") VALUES (${org},'ANTHROPIC',true,${model},${encrypted},${data.workspaceId||null},${JSON.stringify(models)}::jsonb,NOW(),0.25,${member.userId}) ON CONFLICT ("organizationId",provider) DO UPDATE SET "encryptedApiKey"=EXCLUDED."encryptedApiKey","workspaceId"=EXCLUDED."workspaceId",model=EXCLUDED.model,"modelAvailability"=EXCLUDED."modelAvailability","modelsCheckedAt"=NOW(),revision="HubAIProvider".revision+1,"updatedById"=EXCLUDED."updatedById","updatedAt"=NOW()`;
   }else if(data.action==="CONFIGURE"){
    if(!current?.modelAvailability.includes(data.model)||!CLAUDE_MODELS.some(m=>m.id===data.model))throw new ConfigurationError("Valide a chave e selecione um modelo confirmado no catálogo.");
    if(data.enabled&&data.dailyLimitUSD<=0)throw new ConfigurationError("Defina o teto diário antes de ativar o Claude.");
    await tx.$executeRaw`UPDATE "HubAIProvider" SET enabled=${data.enabled},model=${data.model},"dailyPaidTextLimitUSD"=${data.dailyLimitUSD},revision=revision+1,"updatedById"=${member.userId},"updatedAt"=NOW() WHERE "organizationId"=${org} AND provider='ANTHROPIC'`;
   }else{
    if(data.provider==="ANTHROPIC"){
     const config=await claudeConfig(org);if(!config.enabled||!claudeKey(config)||!config.modelAvailability.includes(config.model)||Number(config.dailyPaidTextLimitUSD)<=0)throw new ConfigurationError("Conecte, valide o modelo e ative o Claude antes de selecioná-lo.");
    }else if(!process.env.OPENAI_API_KEY?.trim())throw new ConfigurationError("A chave da OpenAI ainda não está configurada.");
    await tx.$executeRaw`INSERT INTO "HubAIProvider" ("organizationId",provider,enabled,model,"selectedProvider","updatedById") VALUES (${org},'OPENAI',true,${DEFAULT_AI_MODEL},${data.provider},${member.userId}) ON CONFLICT ("organizationId",provider) DO UPDATE SET "selectedProvider"=EXCLUDED."selectedProvider",revision="HubAIProvider".revision+1,"updatedById"=EXCLUDED."updatedById","updatedAt"=NOW()`;
   }
   await tx.auditLog.create({data:{userId:member.userId,action:"AI_PROVIDER_CONNECTION_UPDATED",entity:"Organization",entityId:org,afterData:{action:data.action,...(data.action==="SELECT"?{selectedProvider:data.provider}:data.action==="CONFIGURE"?{provider:"ANTHROPIC",model:data.model,enabled:data.enabled,dailyLimitUSD:data.dailyLimitUSD}:{provider:"ANTHROPIC",models,connectionVerified:true})}}});
  });
  return NextResponse.json(await state(org),{headers});
 }catch(error){return NextResponse.json({error:error instanceof ConfigurationError?error.message:"Não foi possível salvar ou validar o provedor. A configuração anterior foi preservada."},{status:error instanceof ConfigurationError?error.status:503,headers});}
}
