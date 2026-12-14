import {createHash} from "node:crypto";
import {prisma} from "@/lib/prisma";
export const aiFingerprint=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function withAIArtifact<T>(organizationId:string,kind:string,fingerprint:string,generate:()=>Promise<T>):Promise<{result:T;cached:boolean}>{
 const [old]=await prisma.$queryRaw<Array<{status:string;result:T|null}>>`SELECT status,result FROM "HubAIArtifact" WHERE "organizationId"=${organizationId} AND kind=${kind} AND fingerprint=${fingerprint} AND "expiresAt">NOW()`;
 if(old?.status==="READY")return {result:old.result as T,cached:true};
 if(old?.status==="FAILED")throw Error("Esta solicitação falhou recentemente. Aguarde alguns minutos antes de tentar novamente.");
 const claim=await prisma.$queryRaw<Array<{fingerprint:string}>>`INSERT INTO "HubAIArtifact" ("organizationId",kind,fingerprint,"leaseUntil","expiresAt") VALUES (${organizationId},${kind},${fingerprint},NOW()+INTERVAL '10 minutes',NOW()+INTERVAL '30 days') ON CONFLICT ("organizationId",kind,fingerprint) DO UPDATE SET status='PROCESSING',"leaseUntil"=NOW()+INTERVAL '10 minutes',"expiresAt"=NOW()+INTERVAL '30 days',"updatedAt"=NOW() WHERE "HubAIArtifact"."leaseUntil"<NOW() OR "HubAIArtifact"."expiresAt"<=NOW() RETURNING fingerprint`;
 if(!claim.length)throw Error("Esta solicitação já está sendo processada. Aguarde um instante.");
 try{
  const result=await generate();
  await prisma.$executeRaw`UPDATE "HubAIArtifact" SET status='READY',result=${JSON.stringify(result)}::jsonb,"leaseUntil"=NULL,"updatedAt"=NOW() WHERE "organizationId"=${organizationId} AND kind=${kind} AND fingerprint=${fingerprint}`;
  return {result,cached:false};
 }catch(error){
  await prisma.$executeRaw`UPDATE "HubAIArtifact" SET status='FAILED',"leaseUntil"=NULL,"expiresAt"=NOW()+INTERVAL '10 minutes',"updatedAt"=NOW() WHERE "organizationId"=${organizationId} AND kind=${kind} AND fingerprint=${fingerprint}`;
  throw error;
 }
}
