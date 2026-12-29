import "server-only";
import {prisma} from "@/lib/prisma";
import type {McpReadMemo} from "../mcp-checkpoint-model";
export async function openMcpCheckpoint(organizationId:string,clientId:string,runId:string):Promise<McpReadMemo>{
 const [session]=await prisma.$queryRaw<Array<{payload:string}>>`SELECT payload FROM "AuditMcpCheckpoint" WHERE "organizationId"=${organizationId} AND "clientId"=${clientId} AND "runId"=${runId} AND key='session:started'`;
 const expired=session&&Date.now()-Date.parse(session.payload)>86400000;
 // Only transient read checkpoints expire; archived audits and source evidence never do.
 if(expired)await prisma.$executeRaw`DELETE FROM "AuditMcpCheckpoint" WHERE "organizationId"=${organizationId} AND "clientId"=${clientId} AND "runId"=${runId}`;
 if(!session||expired)await prisma.$executeRaw`INSERT INTO "AuditMcpCheckpoint" ("organizationId","clientId","runId",key,payload) VALUES (${organizationId},${clientId},${runId},'session:started',${JSON.stringify(new Date().toISOString())}::jsonb) ON CONFLICT DO NOTHING`;
 const rows=await prisma.$queryRaw<Array<{key:string;payload:unknown}>>`SELECT key,payload FROM "AuditMcpCheckpoint" WHERE "organizationId"=${organizationId} AND "clientId"=${clientId} AND "runId"=${runId}`;
 const saved=new Map(rows.map(r=>[r.key,r.payload]));
 return {get:key=>({found:saved.has(key),value:saved.get(key)}),set:async(key,value)=>{
  await prisma.$executeRaw`INSERT INTO "AuditMcpCheckpoint" ("organizationId","clientId","runId",key,payload) VALUES (${organizationId},${clientId},${runId},${key},${JSON.stringify(value)}::jsonb) ON CONFLICT ("organizationId","runId",key) DO UPDATE SET payload=EXCLUDED.payload,"createdAt"=NOW() WHERE "AuditMcpCheckpoint"."createdAt"<=NOW()-INTERVAL '24 hours'`;
  saved.set(key,value);
 }};
}
