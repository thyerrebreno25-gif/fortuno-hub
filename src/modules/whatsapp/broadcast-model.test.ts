import {expect,it} from "vitest";
import {resolveBroadcast} from "./broadcast-model";
const ticket=(id:string,status:string,date:string)=>({id,status,lastMessageAt:date,senderEmail:"wa-group:123@g.us",senderName:"Grupo",subject:"Grupo",assignedTo:null});
it("resolves a saved client/contact to its current ticket without duplicating historical or closed calls",()=>{
 const result=resolveBroadcast([{clientId:"client",address:"wa-group:123@g.us"}],[{id:"client",name:"Cliente",serviceTickets:[ticket("old","RESOLVED","2026-11-24"),ticket("current","NEW","2026-11-25")]}]);
 expect(result.selections.map(r=>r.destination.id)).toEqual(["current"]);expect(result.unavailable).toBe(0);
});
it("does not silently substitute another contact or send to an unlinked client",()=>{
 const result=resolveBroadcast([{clientId:"client",address:"wa-group:other@g.us"},{clientId:"removed",address:"wa-group:123@g.us"}],[{id:"client",name:"Cliente",serviceTickets:[ticket("old","RESOLVED","2026-11-24")]}]);
 expect(result).toEqual({selections:[],unavailable:2});
});

import {refreshBroadcastSelections} from "./broadcast-model";
it("refreshes a remembered destination to its current ticket while preserving unresolved selections",()=>{
 const saved=[{id:"client",name:"Antigo",destination:ticket("old","RESOLVED","2026-11-24")},{id:"missing",name:"Ausente",destination:{...ticket("other","RESOLVED","2026-11-24"),senderEmail:"wa-group:other@g.us"}}];
 const refreshed=refreshBroadcastSelections(saved,[{id:"client",name:"Cliente atualizado",serviceTickets:[ticket("new","IN_PROGRESS","2026-12-07")]}]);
 expect(refreshed[0]).toMatchObject({id:"client",name:"Cliente atualizado",destination:{id:"new"}});expect(refreshed[1]).toEqual(saved[1]);
 const alternate=refreshBroadcastSelections([saved[0]],[{id:"client",name:"Cliente",serviceTickets:[{...ticket("alternate","NEW","2026-12-07"),senderEmail:"wa-group:different@g.us"}]}]);expect(alternate).toEqual([saved[0]]);
});
