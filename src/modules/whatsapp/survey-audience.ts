import type {Prisma} from "@/generated/prisma/client";

// A group can retain invitations issued before its client link was corrected.
// Include those historical clients without changing any financial registration.
export async function surveyAudience(db:Pick<Prisma.TransactionClient,"serviceTicket">,organizationId:string,clientId:string):Promise<Prisma.WhatsAppSurveyWhereInput>{
 const groups=await db.serviceTicket.findMany({where:{organizationId,clientId,source:"WHATSAPP_API",senderEmail:{startsWith:"wa-group:"}},select:{senderEmail:true},distinct:["senderEmail"]});
 if(!groups.length)return {clientId};
 const destinations=groups.map(group=>group.senderEmail);
 const linked=await db.serviceTicket.findMany({where:{organizationId,source:"WHATSAPP_API",senderEmail:{in:destinations},clientId:{not:null}},select:{clientId:true},distinct:["clientId"]});
 const clients=[...new Set([clientId,...linked.map(row=>row.clientId).filter((id):id is string=>Boolean(id))])];
 return {OR:[{clientId:{in:clients}},{destination:{in:destinations}}]};
}
