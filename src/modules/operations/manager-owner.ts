import {operationClientTeam} from "./teams";
const normalize=(value:string)=>value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/\s+/g," ").trim();
export function managerRoutine(name:string){
 const n=normalize(name||"");
 return n==="auditoria"||/auditor|auditar/.test(n)&&/mensal|mensais|quinzen|contrat/.test(n)||/envi[oa]/.test(n)&&/relatorio/.test(n)||/distribu/.test(n)&&/lucro/.test(n)&&/info|envi[oa]/.test(n);
}
export type ManagerClient={id:string;active?:boolean;notionSquad?:string|null;serviceSquad?:string|null;operationLeaderId?:string|null;payableResponsibleId?:string|null;receivableResponsibleId?:string|null;generalResponsibleId?:string|null};
export type ManagerMember={id:string;userId:string;role:string;isTeamLeader?:boolean;teamLeaderId?:string|null};
/** Client supervision wins. Missing or conflicting relationships never pick a random manager. */
export function clientManager(client:ManagerClient,clients:ManagerClient[],members:ManagerMember[]){
 const people=members.filter(m=>m.role!=="CLIENT"),byUser=new Map(people.map(m=>[m.userId,m])),byId=new Map(people.map(m=>[m.id,m]));
 const direct=client.operationLeaderId&&byUser.has(client.operationLeaderId)?client.operationLeaderId:null;
 if(direct)return {id:direct,source:"CLIENT" as const,ambiguous:false};
 const leaders=(c:ManagerClient)=>[c.payableResponsibleId,c.receivableResponsibleId,c.generalResponsibleId].map(id=>{const member=id?byUser.get(id):null;return member?(["MASTER","ADMIN","MANAGER"].includes(member.role)||member.isTeamLeader?member.userId:byId.get(member.teamLeaderId||"")?.userId):null;}).filter((id):id is string=>Boolean(id));
 const local=[...new Set(leaders(client))];
 if(local.length)return {id:local.length===1?local[0]:null,source:"COLLABORATORS" as const,ambiguous:local.length>1};
 const team=operationClientTeam(client),candidates=new Set<string>();
 if(team)for(const other of clients){if(other.active===false||operationClientTeam(other)!==team)continue;if(other.operationLeaderId&&byUser.has(other.operationLeaderId))candidates.add(other.operationLeaderId);else for(const id of leaders(other))candidates.add(id);}
 return {id:candidates.size===1?[...candidates][0]:null,source:"TEAM" as const,ambiguous:candidates.size>1};
}
