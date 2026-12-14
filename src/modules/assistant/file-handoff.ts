"use client";
import {useEffect,useRef} from "react";
import {notifications} from "@mantine/notifications";
import type {ReaderIntent} from "./file-intent";
type Handoff={id:string;owner:string;expiresAt:number;reader:ReaderIntent["reader"];files:File[];clientId:string|null;bank:string|null};
const DB="fortuno-assistant-handoff";
async function database(){return new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore("files",{keyPath:"id"});r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);});}
async function owner(){const response=await fetch("/api/profile",{cache:"no-store"});const data=await response.json();if(!response.ok||!data.user?.id||!data.organization?.id)throw Error("Sessão indisponível.");return data.organization.id+":"+data.user.id;}
async function operation<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await database();try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction("files",mode),request=run(tx.objectStore("files"));let result:T;request.onsuccess=()=>{result=request.result;};request.onerror=()=>reject(request.error);tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}
export async function saveAssistantHandoff(input:Omit<Handoff,"id"|"owner"|"expiresAt">){
 if(!input.files.length||input.files.length>5||input.files.some(f=>f.size>15*1024*1024))throw Error("Arquivo fora do limite.");
 const currentOwner=await owner(),old=await operation("readonly",s=>s.getAll());
 for(const row of old as Handoff[])if(row.expiresAt<Date.now()||row.owner!==currentOwner)await operation("readwrite",s=>s.delete(row.id));
 const row:Handoff={...input,id:crypto.randomUUID(),owner:currentOwner,expiresAt:Date.now()+15*60*1000};
 await operation("readwrite",s=>s.put(row));return row.id;
}
export async function takeAssistantHandoff(id:string,reader:Handoff["reader"]){
 const row=await operation("readonly",s=>s.get(id)) as Handoff|undefined;
 if(!row||row.reader!==reader||row.expiresAt<Date.now()||row.owner!==await owner())throw Error("O arquivo da Assistente expirou ou pertence a outra sessão. Anexe novamente.");
 await operation("readwrite",s=>s.delete(id));return row;
}
export function useAssistantHandoff(reader:Handoff["reader"],receive:(row:Handoff)=>void){
 const started=useRef(false),callback=useRef(receive);
 useEffect(()=>{callback.current=receive;},[receive]);
 useEffect(()=>{if(started.current)return;const id=new URLSearchParams(window.location.search).get("assistantFile");if(!id)return;started.current=true;
 void takeAssistantHandoff(id,reader).then(row=>{callback.current(row);notifications.show({message:"Arquivo recebido da Assistente. Confira cliente e opções do leitor antes de iniciar.",color:"blue"});const url=new URL(window.location.href);url.searchParams.delete("assistantFile");window.history.replaceState(null,"",url.pathname+url.search);}).catch(error=>notifications.show({message:error instanceof Error?error.message:"Não foi possível receber o arquivo.",color:"red"}));
 },[reader]);
}
