import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
import {aiFingerprint} from "@/modules/ai/artifacts";
import type {PilotReading} from "./pilot-reading";
import {isExactStatement,requireExactStatement} from "../statement-policy";
const key=(clientId:string,start:string,end:string)=>aiFingerprint({kind:"EXACT_STATEMENT",clientId,start,end});
export async function storedStatement(organizationId:string,clientId:string,start:string,end:string){
 const fingerprint=key(clientId,start,end);
 const [row]=await prisma.$queryRaw<Array<{result:PilotReading}>>`SELECT result FROM "HubAIArtifact" WHERE "organizationId"=${organizationId} AND kind='EXACT_STATEMENT' AND fingerprint=${fingerprint} AND status='READY' AND "expiresAt">NOW()`;
 return isExactStatement(row?.result)&&row.result.clientId===clientId&&row.result.start===start&&row.result.end===end?row.result:null;
}
export async function saveStatement(tx:Prisma.TransactionClient,organizationId:string,reading:PilotReading){
 requireExactStatement(reading);
 const fingerprint=key(reading.clientId,reading.start,reading.end);
 await tx.$executeRaw`INSERT INTO "HubAIArtifact" ("organizationId",kind,fingerprint,status,result,"expiresAt") VALUES (${organizationId},'EXACT_STATEMENT',${fingerprint},'READY',${JSON.stringify(reading)}::jsonb,NOW()+INTERVAL '180 days') ON CONFLICT ("organizationId",kind,fingerprint) DO UPDATE SET status='READY',result=EXCLUDED.result,"expiresAt"=EXCLUDED."expiresAt","updatedAt"=NOW()`;
}
