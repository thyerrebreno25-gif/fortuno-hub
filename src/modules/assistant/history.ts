import {prisma} from "@/lib/prisma";
export async function deletedAssistantIds(organizationId:string,userId:string){
 const rows=await prisma.$queryRaw<Array<{conversationId:string}>>`SELECT "conversationId" FROM "AssistantHistoryTrash" WHERE "organizationId"=${organizationId} AND "ownerId"=${userId}`;
 return rows.map(r=>r.conversationId);
}
export async function assistantIsDeleted(organizationId:string,userId:string,id:string){const rows=await prisma.$queryRaw<Array<{conversationId:string}>>`SELECT "conversationId" FROM "AssistantHistoryTrash" WHERE "organizationId"=${organizationId} AND "ownerId"=${userId} AND "conversationId"=${id} LIMIT 1`;return rows.length>0;}
