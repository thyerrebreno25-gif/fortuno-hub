import type {Prisma} from "@/generated/prisma/client";
import {aiDay,aiDayRange,complimentaryDayRange} from "./model";
/** The deployment uses one OpenAI credential; reservations must share its quota. */
export async function openAISharedBudget(db:Pick<Prisma.TransactionClient,"$queryRaw">,now=new Date()){
 const free=complimentaryDayRange(now),paid=aiDayRange(aiDay(now));
 const [row]=await db.$queryRaw<Array<{large:string;small:string;paid:string;total:string;legacy:string}>>`SELECT
 COALESCE(SUM(COALESCE("inputTokens"+"outputTokens","reservedTokens")) FILTER(WHERE "startedAt">=${free.start}::timestamptz AND "startedAt"<${free.end}::timestamptz AND ("complimentaryGroup"='LARGE' OR model LIKE 'gpt-5.4-mini%' OR model LIKE 'gpt-5.6-luna%' OR model LIKE 'gpt-5.6-terra%')),0)::text AS large,
 COALESCE(SUM(COALESCE("inputTokens"+"outputTokens","reservedTokens")) FILTER(WHERE "startedAt">=${free.start}::timestamptz AND "startedAt"<${free.end}::timestamptz AND ("complimentaryGroup"='SMALL' OR model LIKE 'gpt-6-luna%')),0)::text AS small,
 COALESCE(SUM(COALESCE("standardCostUSD","reservedUSD")) FILTER(WHERE "billingRoute"='PAID' AND "startedAt">=${paid.start}::timestamptz AND "startedAt"<${paid.end}::timestamptz),0)::text AS paid,
 (SELECT COALESCE(SUM(COALESCE((metadata->'openAiUsage'->>'inputTokens')::bigint,0)+COALESCE((metadata->'openAiUsage'->>'outputTokens')::bigint,0)),0)::text FROM "AssistantMessage" WHERE role='ASSISTANT' AND "createdAt">=${free.start}::timestamptz AND "createdAt"<${free.end}::timestamptz AND metadata?'openAiUsage' AND COALESCE(metadata->>'centralUsageTracked','false')<>'true') AS legacy,
 (COALESCE(SUM(COALESCE("inputTokens"+"outputTokens","reservedTokens")) FILTER(WHERE "startedAt">=${free.start}::timestamptz AND "startedAt"<${free.end}::timestamptz),0)
 + (SELECT COALESCE(SUM(COALESCE((metadata->'openAiUsage'->>'inputTokens')::bigint,0)+COALESCE((metadata->'openAiUsage'->>'outputTokens')::bigint,0)),0) FROM "AssistantMessage" WHERE role='ASSISTANT' AND "createdAt">=${free.start}::timestamptz AND "createdAt"<${free.end}::timestamptz AND metadata?'openAiUsage' AND COALESCE(metadata->>'centralUsageTracked','false')<>'true'))::text AS total
 FROM "HubAIRequest" WHERE provider='OPENAI' AND "startedAt">=LEAST(${free.start}::timestamptz,${paid.start}::timestamptz)`;
 // Legacy usage has no reliable pool attribution. Reserve it in each pool
 // conservatively, while counting it only once in the global hard limit.
 const legacy=Number(row?.legacy||0),LARGE=Number(row?.large||0)+legacy,SMALL=Number(row?.small||0)+legacy,totalTokens=Number(row?.total??LARGE+SMALL),paidUSD=Number(row?.paid||0);
 if([LARGE,SMALL,totalTokens,paidUSD].some(n=>!Number.isFinite(n)||n<0))throw Error("Não foi possível confirmar a cota de tokens. A chamada foi bloqueada por segurança do orçamento.");
 return {LARGE,SMALL,totalTokens,paidUSD};
}
