import {batchAddress,batchClientRecipient,type BatchDestination} from "./batch-recipients";
export type BroadcastSelection={id:string;name:string;destination:BatchDestination;needsRefresh?:boolean};
export type BroadcastTarget={clientId:string;address:string};
export function resolveBroadcast(targets:BroadcastTarget[],clients:Array<{id:string;name:string;serviceTickets:BatchDestination[]}>){
 const selections:BroadcastSelection[]=[],addresses=new Set<string>();
 for(const target of targets){const client=clients.find(c=>c.id===target.clientId);if(!client||selections.some(s=>s.id===client.id))continue;
  const destination=batchClientRecipient(client).destinations.find(t=>batchAddress(t.senderEmail)===target.address);
  if(!destination||addresses.has(target.address))continue;addresses.add(target.address);selections.push({id:client.id,name:client.name,destination});
 }
 return {selections,unavailable:targets.length-selections.length};
}

/** Refresh metadata only for the same client and physical destination. Unavailable
 * selections remain visible for the scheduling validation instead of being dropped. */
export function refreshBroadcastSelections(selected: BroadcastSelection[], clients: Array<{ id: string; name: string; serviceTickets: BatchDestination[] }>) {
 const updated=resolveBroadcast(selected.map(row=>({clientId:row.id,address:batchAddress(row.destination.senderEmail)})),clients).selections;
 const byId=new Map(updated.map(row=>[row.id,row]));
 return selected.map(row=>byId.get(row.id)||row);
}
