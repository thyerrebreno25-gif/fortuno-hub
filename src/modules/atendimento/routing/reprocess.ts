import {prisma} from "@/lib/prisma";
import {activeMailbox} from "../mailbox-archive";
import {routingFromStoredMessage} from "../email-routing-context";
import {classifyAndRouteEmail} from "./classifier";
const untouchedClient={none:{userId:{not:null},type:{in:["CLIENT_CHANGED","EMAIL_IDENTITY_CONFIRMED"]}}};
export async function rerouteGmailTickets(organizationId:string,ticketId?:string){
 const tickets=await prisma.serviceTicket.findMany({where:{organizationId,source:"GMAIL",clientId:null,status:{not:"SPAM"},AND:[activeMailbox],...(ticketId?{id:ticketId}:{}),history:untouchedClient},orderBy:{updatedAt:"asc"},take:200,include:{history:{where:{userId:{not:null},type:{in:["ASSIGNED","EMAIL_BOX_CHANGED"]}},select:{id:true},take:1},messages:{where:{direction:"INBOUND"},orderBy:{receivedAt:"desc"},take:1,include:{attachments:{select:{name:true}}}}}});
 let changed=0;
 for(const ticket of tickets){const message=ticket.messages[0];if(!message)continue;
 const decision=await classifyAndRouteEmail({aiRouting:true,organizationId,...routingFromStoredMessage(message),senderName:message.fromName,sourceSenderEmail:message.fromEmail,subject:message.subject||ticket.subject,textBody:message.textBody||"",htmlBody:message.htmlBody||"",attachmentNames:message.attachments.map(a=>a.name)});
 const data=decision.clientId||decision.isSpam?{clientId:decision.clientId,routingArea:decision.area,routingSquad:decision.squad,routingConfidence:decision.confidence,routingReason:decision.reason,isSpam:decision.isSpam,spamScore:decision.spamScore,...(!decision.isSpam&&!ticket.assignedToId&&!ticket.history?.length?{assignedToId:decision.assignedToId,assignedAt:decision.assignedToId?new Date():null}:{}),...(decision.isSpam?{status:"SPAM" as const}:{})}:{updatedAt:new Date()};
 await prisma.$transaction(async tx=>{const result=await tx.serviceTicket.updateMany({where:{id:ticket.id,organizationId,clientId:null,AND:[activeMailbox],updatedAt:ticket.updatedAt,history:untouchedClient},data});if(result.count&&(decision.clientId||decision.isSpam)){changed++;await tx.serviceTicketHistory.create({data:{ticketId:ticket.id,type:"AUTO_IDENTIFIED",message:decision.reason,metadata:{clientId:decision.clientId,area:decision.area,confidence:decision.confidence,spam:decision.isSpam,assignedToId:"assignedToId" in data?data.assignedToId:null,identificationOnly:!("assignedToId" in data)}}});}});
 }
 return {checked:tickets.length,changed};
}
