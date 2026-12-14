import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getServiceCenterMember,getServiceCenterPermission} from "@/modules/atendimento/auth";
import {canUseEmailAdministration} from "@/modules/atendimento/email-administration";
import {type Prisma} from "@/generated/prisma/client";
class BusyMailbox extends Error{}
export async function POST(request:Request){
 const member=await getServiceCenterMember();if(!member?.active)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const permission=await getServiceCenterPermission(member.organizationId,member.role);
 if(!permission.canManage||!canUseEmailAdministration(member.role,permission))return NextResponse.json({error:"Configuração restrita à gestão."},{status:403});
 const body=await request.json().catch(()=>null),startsAt=typeof body?.startsAt==="string"?new Date(body.startsAt):null,now=new Date();
 if(!startsAt||!Number.isFinite(+startsAt)||!/(Z|[+-]\d{2}:\d{2})$/.test(body.startsAt)||startsAt<=now||+startsAt>+now+366*86400000)return NextResponse.json({error:"Informe uma data e horário futuros válidos, com fuso horário."},{status:400});
 try{
  const count=await prisma.$transaction(async tx=>{
   const connections=await tx.emailConnection.findMany({where:{organizationId:member.organizationId,provider:"GMAIL",active:true},orderBy:{id:"asc"},select:{id:true,metadata:true}});
   for(const connection of connections){
    const id="gmail-"+connection.id;
    await tx.managementSyncState.upsert({where:{id},create:{id,origin:"gmail"},update:{}});
    const lease=await tx.managementSyncState.updateMany({where:{id,OR:[{leaseUntil:null},{leaseUntil:{lt:now}}]},data:{leaseUntil:new Date(+now+300000)}});
    if(!lease.count)throw new BusyMailbox();
    const metadata:Prisma.JsonObject=connection.metadata&&typeof connection.metadata==="object"&&!Array.isArray(connection.metadata)?{...connection.metadata as Prisma.JsonObject}:{};
    await tx.emailConnection.update({where:{id:connection.id},data:{externalId:null,historyImportCancelledAt:now,metadata:{...metadata,receivingStartsAt:startsAt.toISOString(),receivingScheduledBy:member.userId,receivingScheduledAt:now.toISOString(),liveHistoryId:null,inboxBackfillComplete:true,inboxBackfillPageToken:null,inboxBackfillHistoryId:null}}});
    await tx.managementSyncState.update({where:{id},data:{leaseUntil:null,lastError:null}});
   }
   return connections.length;
  });
  if(!count)return NextResponse.json({error:"Nenhuma caixa Gmail conectada."},{status:404});
  return NextResponse.json({startsAt:startsAt.toISOString(),connections:count,message:"Recebimento programado. Somente e-mails novos a partir do horário definido serão importados; os já existentes foram mantidos."},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){
  if(error instanceof BusyMailbox)return NextResponse.json({error:"Há uma sincronização em andamento. Aguarde sua conclusão e tente programar novamente."},{status:409});
  return NextResponse.json({error:"Não foi possível confirmar a programação. Tente novamente."},{status:503});
 }
}
