// This pilot is intentionally pinned to the verified legal entity, not a name match.
export const AUDIT_PILOT_CLIENT_ID="cmrwa7dz500051kpttyfipnqp";
export const AUDIT_PILOT_DOCUMENT="34825491000121";
export const AUDIT_PILOT_ORGANIZATION="cmrunh6960000l8pt6kvfk64l";
export const AUDIT_PILOT_READING_VERSION=2;
export function isAuditPilotClient(client:{id:string;document?:string|null;organizationId?:string}){
 return client.id===AUDIT_PILOT_CLIENT_ID&&client.document?.replace(/\D/g,"")===AUDIT_PILOT_DOCUMENT&&client.organizationId===AUDIT_PILOT_ORGANIZATION;
}
export function canUseAuditPilot(role:string,client:{id:string;document?:string|null;organizationId?:string}){
 return role==="MASTER"&&isAuditPilotClient(client);
}
