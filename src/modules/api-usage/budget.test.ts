import {afterAll,beforeAll,beforeEach,expect,it} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";
import type {Prisma} from "@/generated/prisma/client";
import {openAISharedBudget} from "./budget";
let db:PGlite;
const now=new Date("2026-12-22T02:00:00Z");
const adapter={$queryRaw:async(parts:TemplateStringsArray,...values:unknown[])=>(await db.query(parts.reduce((sql,part,index)=>sql+(index?"$"+index:"")+part,""),values)).rows} as unknown as Pick<Prisma.TransactionClient,"$queryRaw">;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE TABLE "Organization"(id text PRIMARY KEY);CREATE TABLE "User"(id text PRIMARY KEY);INSERT INTO "Organization" VALUES ('a'),('b');CREATE TABLE "AssistantMessage"(role text,"createdAt" timestamptz,metadata jsonb);`);
 for(const migration of ["20261214103000_ai_provider_usage","20261214120000_ai_complimentary_budget"])await db.exec(await readFile("prisma/migrations/"+migration+"/migration.sql","utf8"));
},30000);
afterAll(()=>db.close());
beforeEach(()=>db.exec('DELETE FROM "HubAIRequest";DELETE FROM "AssistantMessage";'));
const add=(id:string,organization="a",state="PENDING",input:number|null=null,output:number|null=null,started="2026-12-22T01:00:00Z",model="gpt-5.6-terra",reserved=1000)=>db.query(`INSERT INTO "HubAIRequest" (id,"organizationId",provider,feature,endpoint,model,state,"reservedTokens","inputTokens","outputTokens","cachedInputTokens","startedAt") VALUES ($1,$2,'OPENAI','AUDIT_BATCH','responses',$3,$4,$5,$6,$7,900,$8)`,[id,organization,model,state,reserved,input,output,started]);
it("counts all organizations, in-flight calls and uncertain failures; confirmed usage replaces its reservation",async()=>{
 await add("pending","a");await add("complete","b","SUCCESS",100,20);await add("uncertain","b","NETWORK_ERROR");await add("failed","a","FAILED");
 expect(await openAISharedBudget(adapter,now)).toMatchObject({LARGE:3120,totalTokens:3120});
 await db.exec(`UPDATE "HubAIRequest" SET "inputTokens"=50,"outputTokens"=10,state='SUCCESS' WHERE id='pending'`);
 expect(await openAISharedBudget(adapter,now)).toMatchObject({LARGE:2180,totalTokens:2180});
});
it("uses UTC reset, includes secondary/other models globally, and never counts cached input twice",async()=>{
 await add("yesterday","a","SUCCESS",10000,100,"2026-12-21T23:59:59Z");
 await add("boundary","a","SUCCESS",100,20,"2026-12-22T00:00:00Z");
 await add("small","b","SUCCESS",200,30,undefined,"gpt-6-luna");
 await add("other","b","SUCCESS",300,40,undefined,"other-model");
 expect(await openAISharedBudget(adapter,now)).toMatchObject({LARGE:120,SMALL:230,totalTokens:690});
});
it("includes legacy untracked assistant use once and excludes centrally tracked messages",async()=>{
 await add("central","a","SUCCESS",100,20);
 await db.exec(`INSERT INTO "AssistantMessage" VALUES ('ASSISTANT','2026-12-22T00:01Z','{"openAiUsage":{"inputTokens":100,"outputTokens":20},"centralUsageTracked":true}'),('ASSISTANT','2026-12-22T00:02Z','{"openAiUsage":{"inputTokens":50,"outputTokens":5}}'),('USER','2026-12-22T00:03Z','{"openAiUsage":{"inputTokens":9999,"outputTokens":9999}}')`);
 expect(await openAISharedBudget(adapter,now)).toMatchObject({totalTokens:175,LARGE:175,SMALL:55});
});
it("migrates existing paid fallback to zero and is safe to apply again",async()=>{
 await db.exec(`UPDATE "HubAIProvider" SET "paidFallbackEnabled"=true,"dailyPaidTextLimitUSD"=0.25`);
 const migration=await readFile("prisma/migrations/20261222010000_ai_daily_token_cap/migration.sql","utf8");
 await db.exec(migration);await db.exec(migration);
 expect((await db.query(`SELECT "paidFallbackEnabled","dailyPaidTextLimitUSD"::text AS amount FROM "HubAIProvider"`)).rows).toEqual([{paidFallbackEnabled:false,amount:"0.000000"},{paidFallbackEnabled:false,amount:"0.000000"}]);
});

it("initializes feature controls once and preserves later feature/paid choices on redeploy",async()=>{const sql=await readFile("prisma/migrations/20261222123000_ai_feature_controls/migration.sql","utf8");await db.exec(sql);await db.exec(`UPDATE "HubAIProvider" SET "paidFallbackEnabled"=true,"dailyPaidTextLimitUSD"=.4,"disabledFeatures"='["EMAIL_WRITING"]' WHERE "organizationId"='a'`);await db.exec(sql);expect((await db.query(`SELECT "paidFallbackEnabled","dailyPaidTextLimitUSD"::text amount,"disabledFeatures" FROM "HubAIProvider" WHERE "organizationId"='a'`)).rows[0]).toEqual({paidFallbackEnabled:true,amount:"0.400000",disabledFeatures:["EMAIL_WRITING"]});});
