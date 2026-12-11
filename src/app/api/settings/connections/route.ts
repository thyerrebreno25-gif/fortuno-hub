import {NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";
import {getSettingsMember,SETTINGS_ADMIN_ROLES} from "@/modules/settings/server/settings-auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
import {collectIntegrationHealth,monitorId} from "@/modules/integrations/health-server";
import {alertRecipients,incidentPrefix,runIntegrationMonitor} from "@/modules/integrations/health-monitor";
export const maxDuration=60;
async function access(){
 const member=await getSettingsMember();
 if(!member)return null;
 if(!SETTINGS_ADMIN_ROLES.has(member.role))return false;
 const [active,permissions]=await Promise.all([
  prisma.organizationMember.findFirst({where:{id:member.id,organizationId:member.organizationId,active:true},select:{id:true}}),
  getRolePermissions(member.organizationId,member.role)
 ]);
 return active&&permissions.SETTINGS.canView?member:false;
}
async function respond(manual:boolean){
 const member=await access();
 if(!member)return NextResponse.json({error:member===null?"Sessão inválida.":"Somente administradores autorizados podem consultar as conexões."},{status:member===null?401:403});
 try{
  const verification=manual?await runIntegrationMonitor(member.organizationId,new Date(),true):null;
  const [health,monitor,incidents,members]=await Promise.all([
   collectIntegrationHealth(member.organizationId),
   prisma.managementSyncState.findUnique({where:{id:monitorId(member.organizationId)},select:{lastFinishedAt:true,lastStartedAt:true,lastError:true,leaseUntil:true}}),
   prisma.notice.findMany({where:{organizationId:member.organizationId,id:{startsWith:incidentPrefix(member.organizationId)}},orderBy:{createdAt:"desc"},take:30,select:{id:true,title:true,createdAt:true,closedAt:true,priority:true}}),
   prisma.organizationMember.findMany({where:{organizationId:member.organizationId,active:true,role:{in:["MASTER","ADMIN"]}},select:{role:true,user:{select:{name:true}}}})
  ]);
  return NextResponse.json({...health,monitor,incidents,recipients:alertRecipients(members).map(m=>m.user.name||"Administrador"),verification},{headers:{"Cache-Control":"private, no-store"}});
 }catch{return NextResponse.json({error:"Não foi possível verificar as conexões. Tente novamente; isso não desconecta nenhum serviço."},{status:503,headers:{"Cache-Control":"private, no-store"}});}
}
export async function GET(){return respond(false);}
export async function POST(){return respond(true);}
