import {portfolioClientWhere} from "./client-portfolio";
import {emailBoxFilter} from "./email-boxes";
import type { Prisma } from "@/generated/prisma/client";
import { emailChannel } from "./email-channel";
import { activeMailbox, archivedMailbox, trashedMailbox } from "./mailbox-archive";
export const mailboxViews = ["GENERAL", "SENT", "MINE", "TEAM", "UNASSIGNED", "WAITING", "RESOLVED", "SPAM", "ARCHIVED", "TRASH"];
export function mailboxScope(input: { organizationId: string; userId: string; canManage: boolean; view: string; assignedToId?: string; clientId?: string; box?:string; portfolio?:string; search?: string }): Prisma.ServiceTicketWhereInput {
 const where: Prisma.ServiceTicketWhereInput = { organizationId: input.organizationId, ...emailChannel, ...(input.view === "TRASH" ? trashedMailbox : input.view === "ARCHIVED" ? archivedMailbox : activeMailbox) };
 if(input.view === "MINE") where.assignedToId = input.userId;
 else if(input.view === "UNASSIGNED") where.assignedToId = null;
 else if(input.assignedToId) where.assignedToId = input.assignedToId;
 else if(!input.canManage && input.view !== "GENERAL" && input.view !== "SENT") where.assignedToId = input.userId;
 if(input.view === "MINE" || input.view === "UNASSIGNED") where.status = {notIn:["SPAM","RESOLVED"]};
 else if(input.view === "WAITING") where.status = {in:["WAITING_CUSTOMER","WAITING_INTERNAL"]};
 else if(input.view === "RESOLVED" || input.view === "SPAM") where.status = input.view === "SPAM" ? "SPAM" : "RESOLVED";
 else if(input.view !== "ARCHIVED" && input.view !== "TRASH") where.status = {not:"SPAM"};
 if(input.clientId) where.clientId = input.clientId === "UNIDENTIFIED" ? null : input.clientId;
 if(input.view==="SENT")where.history={...where.history,some:{type:"GMAIL_NEW_MESSAGE_SENT",userId:input.userId}};
 const filters:Prisma.ServiceTicketWhereInput[]=[];
 if(input.box)filters.push(emailBoxFilter(input.box));
 if(input.portfolio==="MINE"&&input.view!=="SENT")filters.push({client:portfolioClientWhere(input.userId)});
 if(filters.length)where.AND=filters;
 if(input.search) where.OR = [{subject:{contains:input.search,mode:"insensitive"}},{senderEmail:{contains:input.search,mode:"insensitive"}},{senderName:{contains:input.search,mode:"insensitive"}},{client:{name:{contains:input.search,mode:"insensitive"}}}];
 return where;
}
