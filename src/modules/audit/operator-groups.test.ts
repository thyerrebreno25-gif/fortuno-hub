import {expect,it} from "vitest";
import {operatorClientGroups} from "./operator-groups";
it("keeps all fifteen adjustments for the same client in one card across audits, without mixing clients or losing action ids",()=>{
 const client={id:"a",name:"Cliente A"},rows=Array.from({length:15},(_,i)=>({id:"f"+i,status:i===0?"VALIDATED":"SENT"}));
 const groups=operatorClientGroups([{id:"old",client,findings:rows.slice(0,7)},{id:"new",client,findings:rows.slice(7)},{id:"other",client:{id:"b",name:"Cliente B"},findings:[{id:"other",status:"SENT"}]}]);
 expect(groups).toHaveLength(2);expect(groups[0]).toMatchObject({client,pending:14});expect(groups[0].findings).toEqual(rows);expect(groups[0].audits.map(a=>a.id)).toEqual(["old","new"]);
});
