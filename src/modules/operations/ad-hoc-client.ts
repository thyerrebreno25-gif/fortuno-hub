"use client";
import type {AdHocClient,AdHocDay} from "./ad-hoc-model";
import type {OperationTimerSnapshot} from "./timer-client";
export const AD_HOC_OPEN="fortuno:ad-hoc-open";
export function openAdHocActivity(){window.dispatchEvent(new Event(AD_HOC_OPEN));}
export function adHocSeconds(client:AdHocClient,now:number,closesAt:string){return client.seconds+(client.startedAt?Math.max(0,Math.floor((Math.min(now,Date.parse(closesAt))-Date.parse(client.startedAt))/1000)):0);}
export function adHocSnapshot(day:AdHocDay,client:AdHocClient):OperationTimerSnapshot{return {kind:"AD_HOC",clientId:client.id,closesAt:day.closesAt,activityId:`ad-hoc:${day.day}:${client.id}`,title:"Atividades avulsas",clientName:client.name,status:client.startedAt?"IN_PROGRESS":"PAUSED",running:Boolean(client.startedAt)&&!day.closed,startedAt:client.startedAt,seconds:client.seconds,canPause:day.canEdit,canResume:day.canEdit&&client.inPortfolio&&!day.closed,canComplete:false};}
export function previewAdHocTimer(day:AdHocDay,clientId:string,action:"start"|"stop",now:number):AdHocDay{return {...day,clients:day.clients.map(client=>({...client,seconds:adHocSeconds(client,now,day.closesAt),startedAt:action==="start"&&client.id===clientId?new Date(now).toISOString():null}))};}
