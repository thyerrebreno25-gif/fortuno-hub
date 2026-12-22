import "server-only";
import {prisma} from "@/lib/prisma";
import {decryptIntegrationSecret} from "@/modules/purchase-invoices/server/crypto";
import {DEFAULT_CLAUDE_MODEL,type ClaudePublicConfig} from "./claude-model";
import {aiDay,aiDayRange} from "./model";
export type TextProvider="OPENAI"|"ANTHROPIC";
export type ClaudeConfig={encryptedApiKey:string|null;workspaceId:string|null;enabled:boolean;model:string;modelAvailability:string[];modelsCheckedAt:Date|null;dailyPaidTextLimitUSD:number|string;revision:number};
export async function selectedTextProvider(organizationId:string):Promise<TextProvider>{
 const [row]=await prisma.$queryRaw<Array<{selectedProvider:string}>>`SELECT "selectedProvider" FROM "HubAIProvider" WHERE "organizationId"=${organizationId} AND provider='OPENAI'`;
 return row?.selectedProvider==="ANTHROPIC"?"ANTHROPIC":"OPENAI";
}
export async function claudeConfig(organizationId:string):Promise<ClaudeConfig>{
 const [row]=await prisma.$queryRaw<ClaudeConfig[]>`SELECT "encryptedApiKey","workspaceId",enabled,model,"modelAvailability","modelsCheckedAt","dailyPaidTextLimitUSD",revision FROM "HubAIProvider" WHERE "organizationId"=${organizationId} AND provider='ANTHROPIC'`;
 return row||{encryptedApiKey:null,workspaceId:null,enabled:false,model:DEFAULT_CLAUDE_MODEL,modelAvailability:[],modelsCheckedAt:null,dailyPaidTextLimitUSD:.25,revision:0};
}
export function claudeKey(config:ClaudeConfig){return config.encryptedApiKey?decryptIntegrationSecret(config.encryptedApiKey):process.env.ANTHROPIC_API_KEY?.trim()||null;}
export async function claudePublicConfig(organizationId:string):Promise<ClaudePublicConfig>{
 const config=await claudeConfig(organizationId),range=aiDayRange(aiDay());
 const [usage]=await prisma.$queryRaw<Array<{used:string}>>`SELECT COALESCE(SUM(COALESCE("standardCostUSD","reservedUSD")),0)::text AS used FROM "HubAIRequest" WHERE "organizationId"=${organizationId} AND provider='ANTHROPIC' AND "startedAt">=${range.start} AND "startedAt"<${range.end}`;
 return {configured:Boolean(config.encryptedApiKey||process.env.ANTHROPIC_API_KEY?.trim()),enabled:config.enabled,model:config.model,models:config.modelAvailability||[],checkedAt:config.modelsCheckedAt?new Date(config.modelsCheckedAt).toISOString():null,dailyLimitUSD:Number(config.dailyPaidTextLimitUSD),dailyUsedUSD:Number(usage?.used||0),revision:config.revision,workspaceId:config.workspaceId};
}
export function claudeHeaders(key:string,workspaceId?:string|null){return {Authorization:"Bearer "+key,"anthropic-version":"2026-10-21",...(workspaceId?{"anthropic-workspace-id":workspaceId}:{})};}
// Callers keep their existing request shape. The router owns credentials and
// replaces headers before contacting Claude; this marker is never a real key.
export async function textAIKey(organizationId:string){
 if(await selectedTextProvider(organizationId)==="ANTHROPIC"){const config=await claudeConfig(organizationId);return config.enabled&&Boolean(config.encryptedApiKey||process.env.ANTHROPIC_API_KEY?.trim())?"provider-managed":undefined;}
 return process.env.OPENAI_API_KEY?.trim();
}
