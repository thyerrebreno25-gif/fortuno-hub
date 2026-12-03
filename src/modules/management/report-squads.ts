import {canonicalTeam,operationClientTeam} from "@/modules/operations/teams";
export const SHARED_REPORT_SQUAD="Compartilhado / sem squad";
type Client={notionSquad?:string|null;serviceSquad?:string|null;operationLeaderId:string|null;payableResponsibleId:string|null;receivableResponsibleId:string|null;generalResponsibleId:string|null};
/** Resolve the person's team from their registered manager's client portfolio.
 * Mixed portfolios stay explicit instead of counting a person in two totals. */
export function reportSquadAssignments(people:Array<{userId:string;leaderId:string|null}>,clients:Client[]){
  const led=new Map<string,Set<string>>(),direct=new Map<string,Set<string>>();
  const add=(index:Map<string,Set<string>>,id:string|null,team:string)=>{if(!id)return;const teams=index.get(id)||new Set<string>();teams.add(team);index.set(id,teams);};
  for(const client of clients){const team=operationClientTeam(client);if(!team)continue;add(led,client.operationLeaderId,team);for(const id of [client.payableResponsibleId,client.receivableResponsibleId,client.generalResponsibleId])add(direct,id,team);}
  const unique=(teams?:Set<string>)=>teams?.size===1?[...teams][0]:null;
  return new Map(people.map(person=>{const managed=led.get(person.userId)||led.get(person.leaderId||"");return [person.userId,managed?.size?unique(managed)||SHARED_REPORT_SQUAD:unique(direct.get(person.userId))||SHARED_REPORT_SQUAD];}));
}
export function reportSquad(value:string|null|undefined){return !value||value.toLowerCase()===SHARED_REPORT_SQUAD.toLowerCase()?SHARED_REPORT_SQUAD:canonicalTeam(value)||SHARED_REPORT_SQUAD;}
