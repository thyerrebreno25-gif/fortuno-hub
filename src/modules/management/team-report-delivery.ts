
import "server-only";
import {randomUUID} from "node:crypto";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {buildOperatorDayReport} from "./operator-report-server";
import {readReportSpace,reportChatAccessToken,validReportSpace} from "./operator-report-google";
import {chatRequestId,reportSchedule,uploadReportAttachment,postReportPdf} from "./operator-report-delivery";
import {createTeamReportImage} from "./team-report-image";
import {isReportTeam,teamReportSnapshot,teamReportMessage,type ReportTeam} from "./team-report-model";
import type {OperatorDayReport} from "./operator-report-model";
type Config={organizationId:string;team:ReportTeam;revision:string;configuredById:string;destinationName:string;spaceName:string;enabled:boolean;updatedAt:Date};
type Attachment={resourceName?:string;attachmentUploadToken?:string};
export async function teamReportConfigs(org:string){
 return prisma.$queryRaw<Array<Omit<Config,"organizationId"|"configuredById">&{last:{day:string;status:string;sentAt:string|null;lastError:string|null}|null}>>(Prisma.sql`
 SELECT c.team,c.revision,c."destinationName",c."spaceName",c.enabled,c."updatedAt",
 (SELECT jsonb_build_object('day',d.day,'status',d.status,'sentAt',d."sentAt",'lastError',d."lastError")
  FROM "OperatorTeamReportDelivery" d WHERE d."organizationId"=c."organizationId" AND d.team=c.team AND d."configRevision"=c.revision ORDER BY d.day DESC LIMIT 1) AS last
 FROM "OperatorTeamReportConfig" c WHERE c."organizationId"=${org} ORDER BY c.team`);
}
export async function saveTeamReportConfig(input:{organizationId:string;userId:string;team:ReportTeam;spaceName:string;enabled:boolean}){
 if(!isReportTeam(input.team)||!validReportSpace(input.spaceName))throw Error("Equipe ou destino inválido.");
 const token=await reportChatAccessToken(input.organizationId,input.userId),space=await readReportSpace(token,input.spaceName);
 await prisma.$transaction(async tx=>{
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${"team-report:"+input.organizationId}))`);
  const [other]=await tx.$queryRaw<Array<{team:string}>>(Prisma.sql`SELECT team FROM "OperatorTeamReportConfig" WHERE "organizationId"=${input.organizationId} AND "spaceName"=${space.name} AND team<>${input.team}`);
  if(other)throw Error("Cada time precisa de um grupo diferente.");
  await tx.$executeRaw(Prisma.sql`INSERT INTO "OperatorTeamReportConfig" ("organizationId",team,revision,"configuredById","destinationName","spaceName",enabled)
   VALUES (${input.organizationId},${input.team},${randomUUID()},${input.userId},${space.displayName},${space.name},${input.enabled})
   ON CONFLICT ("organizationId",team) DO UPDATE SET revision=EXCLUDED.revision,"configuredById"=EXCLUDED."configuredById","destinationName"=EXCLUDED."destinationName","spaceName"=EXCLUDED."spaceName",enabled=EXCLUDED.enabled,"updatedAt"=CURRENT_TIMESTAMP
   WHERE ("OperatorTeamReportConfig"."spaceName","OperatorTeamReportConfig".enabled,"OperatorTeamReportConfig"."configuredById") IS DISTINCT FROM (EXCLUDED."spaceName",EXCLUDED.enabled,EXCLUDED."configuredById")`);
  await tx.auditLog.create({data:{userId:input.userId,action:"TEAM_REPORT_CONFIGURED",entity:"Organization",entityId:input.organizationId,afterData:{team:input.team,destinationName:space.displayName,enabled:input.enabled}}});
 });
 return teamReportConfigs(input.organizationId);
}
export const teamChatRequestId=(org:string,team:ReportTeam,day:string)=>chatRequestId(org,"team-service:"+team+":"+day);
/** Independent deliveries: no dashboard publishing, full-company image or management message. */
export async function processDailyTeamReports(now=new Date()){
 const schedule=reportSchedule(now,"SERVICE");if(!schedule)return;const {day,cutoff}=schedule;
 const configs=await prisma.$queryRaw<Config[]>(Prisma.sql`SELECT * FROM "OperatorTeamReportConfig" WHERE enabled=true AND "updatedAt"<=${cutoff} ORDER BY "organizationId",team LIMIT 100`);
 const reports=new Map<string,OperatorDayReport>();
 for(const config of configs){
  let leaseId:string|undefined;
  try{
   if(!isReportTeam(config.team)||!validReportSpace(config.spaceName))continue;
   const member=await prisma.organizationMember.findFirst({where:{organizationId:config.organizationId,userId:config.configuredById,active:true,role:{in:["MASTER","ADMIN"]}},select:{id:true,userId:true,organizationId:true,role:true}});
   if(!member)continue;
   const p=await getRolePermissions(member.organizationId,member.role);
   if(!p.MANAGEMENT.canView||!p.MANAGEMENT.canManage||!p.MANAGEMENT.canExport)continue;
   const [existing]=await prisma.$queryRaw<Array<{status:string;configRevision:string;snapshot:OperatorDayReport}>>(Prisma.sql`SELECT status,"configRevision",snapshot FROM "OperatorTeamReportDelivery" WHERE "organizationId"=${config.organizationId} AND team=${config.team} AND day=${day}`);
   if(existing?.status==="SENT"||existing&&existing.configRevision!==config.revision)continue;
   if(existing&&((existing.snapshot.available.whatsapp&&!p.WHATSAPP.canView)||(existing.snapshot.available.operations&&!p.OPERATIONS.canView)||(existing.snapshot.available.daily&&!p.DAILY_ACTIVITIES.canView)||(existing.snapshot.available.email&&!p.SERVICE_CENTER?.canView)))continue;
   if(!existing){
    const key=config.organizationId+":"+config.configuredById;
    let report=reports.get(key);if(!report){report=await buildOperatorDayReport(member,day,now,"SERVICE");reports.set(key,report);}
    const snapshot=teamReportSnapshot(report,config.team);
    await prisma.$executeRaw(Prisma.sql`INSERT INTO "OperatorTeamReportDelivery" ("organizationId",team,day,"configRevision",snapshot) VALUES (${config.organizationId},${config.team},${day},${config.revision},${JSON.stringify(snapshot)}::jsonb) ON CONFLICT ("organizationId",team,day) DO NOTHING`);
   }
   leaseId=randomUUID();
   const [delivery]=await prisma.$queryRaw<Array<{snapshot:OperatorDayReport;imageBase64:string|null;attachmentRef:Attachment|null}>>(Prisma.sql`UPDATE "OperatorTeamReportDelivery" d SET status='SENDING',"leaseId"=${leaseId},"leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '2 minutes',attempts=attempts+1
    WHERE d."organizationId"=${config.organizationId} AND team=${config.team} AND day=${day} AND "configRevision"=${config.revision}
    AND status IN ('READY','FAILED','SENDING') AND attempts<8 AND ("leaseUntil" IS NULL OR "leaseUntil"<CURRENT_TIMESTAMP) AND ("retryAt" IS NULL OR "retryAt"<=CURRENT_TIMESTAMP)
    AND EXISTS(SELECT 1 FROM "OperatorTeamReportConfig" c WHERE c."organizationId"=d."organizationId" AND c.team=d.team AND c.enabled=true AND c.revision=d."configRevision")
    RETURNING snapshot,"imageBase64","attachmentRef"`);
   if(!delivery)continue;
   const allowed=()=>prisma.$executeRaw(Prisma.sql`UPDATE "OperatorTeamReportDelivery" d SET "leaseUntil"=CURRENT_TIMESTAMP+INTERVAL '2 minutes' WHERE d."organizationId"=${config.organizationId} AND team=${config.team} AND day=${day} AND "leaseId"=${leaseId} AND EXISTS(SELECT 1 FROM "OperatorTeamReportConfig" c WHERE c."organizationId"=d."organizationId" AND c.team=d.team AND c.enabled=true AND c.revision=d."configRevision")`);
   if(!delivery.imageBase64){
    delivery.imageBase64=Buffer.from(await createTeamReportImage(delivery.snapshot,config.team)).toString("base64");
    if(!await prisma.$executeRaw(Prisma.sql`UPDATE "OperatorTeamReportDelivery" SET "imageBase64"=${delivery.imageBase64} WHERE "organizationId"=${config.organizationId} AND team=${config.team} AND day=${day} AND "leaseId"=${leaseId}`))throw Error("Imagem não confirmada.");
   }
   if(!await allowed())throw Error("Configuração alterada.");
   const token=await reportChatAccessToken(config.organizationId,config.configuredById);
   if(!delivery.attachmentRef){
    delivery.attachmentRef=await uploadReportAttachment(token,config.spaceName,day,Buffer.from(delivery.imageBase64,"base64"),"SERVICE");
    if(!await prisma.$executeRaw(Prisma.sql`UPDATE "OperatorTeamReportDelivery" SET "attachmentRef"=${JSON.stringify(delivery.attachmentRef)}::jsonb WHERE "organizationId"=${config.organizationId} AND team=${config.team} AND day=${day} AND "leaseId"=${leaseId}`))throw Error("Anexo não confirmado.");
   }
   if(!await allowed())throw Error("Configuração alterada.");
   await postReportPdf(token,config.spaceName,teamReportMessage(config.team,day),delivery.attachmentRef,teamChatRequestId(config.organizationId,config.team,day));
   await prisma.$executeRaw(Prisma.sql`UPDATE "OperatorTeamReportDelivery" SET status='SENT',"sentAt"=CURRENT_TIMESTAMP,"lastError"=NULL,"leaseId"=NULL,"leaseUntil"=NULL WHERE "organizationId"=${config.organizationId} AND team=${config.team} AND day=${day} AND "leaseId"=${leaseId}`);
  }catch{
   if(leaseId)await prisma.$executeRaw(Prisma.sql`UPDATE "OperatorTeamReportDelivery" SET status='FAILED',"lastError"='Entrega do resumo do time não confirmada. Confira a conexão Google Chat e o grupo configurado.',"retryAt"=CURRENT_TIMESTAMP+INTERVAL '5 minutes',"leaseId"=NULL,"leaseUntil"=NULL WHERE "organizationId"=${config.organizationId} AND team=${config.team} AND day=${day} AND "leaseId"=${leaseId}`).catch(()=>undefined);
  }
 }
}
