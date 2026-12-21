import {prisma} from "@/lib/prisma";
import type {Prisma} from "@/generated/prisma/client";
export const auditOrgLock=(organizationId:string)=>"audit-organization:"+organizationId;
export async function lockAuditOrganization(tx:Prisma.TransactionClient,organizationId:string){await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${auditOrgLock(organizationId)}))`;}
export async function auditGeneration(organizationId:string,db:Pick<typeof prisma,"$queryRaw">=prisma){const [row]=await db.$queryRaw<Array<{generation:number}>>`SELECT generation FROM "AuditResetState" WHERE "organizationId"=${organizationId}`;return row?.generation||0;}
export async function guardAuditGeneration(tx:Prisma.TransactionClient,organizationId:string,expected:number){await lockAuditOrganization(tx,organizationId);if(await auditGeneration(organizationId,tx)!==expected)throw Error("A área de auditoria foi zerada durante esta leitura. Inicie uma nova análise.");}
