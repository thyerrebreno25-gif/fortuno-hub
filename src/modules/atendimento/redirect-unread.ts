import {Prisma} from '@/generated/prisma/client';
export function redirectUnreadQuery(organizationId:string,ticketIds:string[],userId:string|null){return Prisma.sql`DELETE FROM "EmailReadState" WHERE "organizationId"=${organizationId} AND "ticketId" IN (${Prisma.join(ticketIds)}) ${userId?Prisma.sql`AND "userId"=${userId}`:Prisma.empty}`;}
