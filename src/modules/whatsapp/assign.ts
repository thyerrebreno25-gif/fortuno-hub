import "server-only";
import {prisma} from "@/lib/prisma";
import {getWhatsAppPermission} from "@/modules/atendimento/auth";
export class WhatsAppAssignError extends Error{constructor(message:string,public status:number){super(message);}}
type Current={id:string;organizationId:string;assignedToId:string|null;status:string;recipientEmail:string|null};
type Actor={organizationId:string;userId:string;user:{name:string|null;email:string}};
export async function assignWhatsAppTicket(current:Current,actor:Actor,canManage:boolean,requestedId?:unknown){
 if(current.organizationId!==actor.organizationId)throw new WhatsAppAssignError("Atendimento não encontrado.",404);
 if(["RESOLVED","SPAM"].includes(current.status))throw new WhatsAppAssignError("Este atendimento já foi finalizado.",400);
 if(current.assignedToId&&current.assignedToId!==actor.userId&&!canManage)throw new WhatsAppAssignError("Este atendimento está com outro operador.",403);
 const assignedToId=canManage&&typeof requestedId==="string"&&requestedId?requestedId:actor.userId;
 if(current.assignedToId===assignedToId)return;
 const target=await prisma.organizationMember.findFirst({where:{organizationId:actor.organizationId,userId:assignedToId,active:true,role:{not:"CLIENT"}},select:{role:true,user:{select:{name:true,email:true}}}});
 if(!target)throw new WhatsAppAssignError("Colaborador inválido ou inativo.",400);
 const permission=await getWhatsAppPermission(actor.organizationId,target.role);
 if(!permission.canView||!permission.canEdit)throw new WhatsAppAssignError("O colaborador não tem permissão para atender no WhatsApp.",400);
 const name=target.user.name||target.user.email,actorName=actor.user.name||actor.user.email,now=new Date();
 const text=assignedToId===actor.userId?name+" assumiu este chamado.":actorName+" atribuiu este chamado a "+name+".";
 await prisma.$transaction(async tx=>{
  const changed=await tx.serviceTicket.updateMany({where:{id:current.id,organizationId:actor.organizationId,recipientEmail:current.recipientEmail,mergedIntoId:null,assignedToId:current.assignedToId,status:{notIn:["RESOLVED","SPAM"]}},data:{assignedToId,assignedAt:now,status:current.status==="NEW"?"IN_PROGRESS":current.status as "IN_PROGRESS",routingReason:"Atendimento assumido ou atribuído manualmente."}});
  if(!changed.count)throw new WhatsAppAssignError("Este chamado foi assumido ou alterado por outro operador. A lista será atualizada.",409);
  const metadata={assignedToId,previousAssignedToId:current.assignedToId,type:"WHATSAPP_ASSIGNED"};
  await tx.serviceTicketHistory.create({data:{ticketId:current.id,userId:actor.userId,type:"WHATSAPP_ASSIGNED",message:text,metadata}});
  await tx.serviceMessage.create({data:{ticketId:current.id,direction:"INTERNAL",fromName:actorName,fromEmail:actor.user.email,toEmails:[],textBody:text,receivedAt:now,providerMetadata:{...metadata,accountPhone:current.recipientEmail?.startsWith("wa-account:")?current.recipientEmail.split(":").at(-1):null}}});
 });
}
