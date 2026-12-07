import { expect, it } from "vitest";
import { broadcastSelectionKey, decodeBroadcastSelection, encodeBroadcastSelection } from "./broadcast-selection-storage";
const row={id:"client",name:"Cliente",destination:{id:"ticket",senderName:"Grupo",subject:"Grupo",senderEmail:"wa-group:123@g.us",status:"RESOLVED",lastMessageAt:"2026-12-07T12:00:00.000Z",assignedTo:{name:"Operador",email:"operator@example.test"}}};
it("restores the selected list and recipients after closing without storing messages, schedules or owner details",()=>{
 const id="5d28aa69-d6a3-48ba-a1dd-384084f33a9a"; const raw=encodeBroadcastSelection(id,[row]); const restored=decodeBroadcastSelection(raw);
 expect(restored).toMatchObject({listId:id,selections:[{id:"client",name:"Cliente",destination:{id:"ticket",senderEmail:"wa-group:123@g.us",assignedTo:null}}]});
 expect(raw).not.toContain("operator@example.test"); expect(raw).not.toContain("scheduledAt"); expect(raw).not.toContain("message");
});
it("isolates users and WhatsApp connections and preserves an intentionally cleared selection",()=>{
 expect(broadcastSelectionKey("operator-a:account")).not.toBe(broadcastSelectionKey("operator-b:account")); expect(broadcastSelectionKey("operator-a:account")).not.toBe(broadcastSelectionKey("operator-a:other-account"));
 expect(decodeBroadcastSelection(encodeBroadcastSelection(null,[]))).toEqual({listId:null,selections:[]});
});
it("rejects malformed, oversized and duplicate-client drafts",()=>{
 expect(decodeBroadcastSelection("not-json")).toBeNull(); expect(decodeBroadcastSelection(JSON.stringify({version:2,listId:null,selections:[]}))).toBeNull();
 expect(decodeBroadcastSelection(encodeBroadcastSelection(null,[row,row]))).toBeNull(); expect(decodeBroadcastSelection(encodeBroadcastSelection(null,Array.from({length:1001},(_,i)=>({...row,id:"c"+i}))))).toBeNull();
});
