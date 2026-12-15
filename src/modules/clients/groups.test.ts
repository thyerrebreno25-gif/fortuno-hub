
import {expect,it} from "vitest";
import {CLIENT_GROUPS,clientFilterOptions,clientViewId,clientViewIdentity,expandClientIds,groupClientRows} from "./groups";
const group=CLIENT_GROUPS[0],members=group.clientIds.map((id,i)=>({id,name:"Unidade "+i}));
it("agrupa somente os cinco IDs confirmados, mesmo que o nome cadastrado seja alterado",()=>{
 expect(new Set(members.map(c=>clientViewId(c.id)))).toEqual(new Set([group.id]));
 expect(clientViewIdentity({...members[0],name:"Nome alterado"})).toEqual({id:group.id,name:"Grupo JadLog"});
 expect(clientViewIdentity({id:"outro",name:"PL Serviços - 22"})).toEqual({id:"outro",name:"PL Serviços - 22"});
});
it("filtros expandem o grupo sem repetir uma unidade já selecionada e falham fechados para grupo desconhecido",()=>{
 expect(expandClientIds([group.id,members[0].id])).toEqual([...group.clientIds]);
 expect(expandClientIds(["client-group:desconhecido"])).toEqual([]);
});
it("a apresentação não acrescenta unidades fora do catálogo permitido",()=>{
 const rows=groupClientRows(members.slice(0,2),c=>c);
 expect(rows).toHaveLength(1);expect(rows[0].clientIds).toEqual(members.slice(0,2).map(c=>c.id));
 expect(clientFilterOptions([])).toEqual([]);
 expect(clientFilterOptions(members)).toEqual([{value:group.id,label:"Grupo JadLog"}]);
 expect(clientFilterOptions(members,[members[0].id])).toContainEqual({value:members[0].id,label:"Grupo JadLog · Unidade 0"});
});
it("preserva cada atividade e o cliente original ao agrupar a visualização",()=>{
 const activities=members.map((client,i)=>({id:"t"+i,client}));
 const result=groupClientRows(activities,a=>a.client);
 expect(result[0].rows).toEqual(activities);expect(activities[0].client.id).toBe(members[0].id);
});
