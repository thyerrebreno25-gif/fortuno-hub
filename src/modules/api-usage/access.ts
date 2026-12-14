import {getMemberForModule} from "@/modules/assistant/auth";
import {getRolePermissions} from "@/modules/permissions/permissions";
export async function apiUsageMember(){
 const member=await getMemberForModule("SETTINGS");
 if(!member||!["MASTER","ADMIN"].includes(member.role))return null;
 const permission=(await getRolePermissions(member.organizationId,member.role)).SETTINGS;
 return permission.canView&&permission.canManage?member:null;
}
