import {expect,it} from "vitest";
import {adHocDay,boundedAdHocEntry} from "./ad-hoc-model";
import {adHocSeconds,previewAdHocTimer} from "./ad-hoc-client";
import {operationTimerSeconds} from "./timer-client";
it("uses the Brasília day and closes exactly at 20h, resetting the next day rather than deleting history",()=>{
 expect(adHocDay(new Date("2026-12-03T22:59:59Z"))).toMatchObject({day:"2026-12-03",closed:false,closesAt:"2026-12-03T23:00:00.000Z"});
 expect(adHocDay(new Date("2026-12-03T23:00Z")).closed).toBe(true);
 expect(adHocDay(new Date("2026-12-04T02:59Z"))).toMatchObject({day:"2026-12-03",closed:true});
 expect(adHocDay(new Date("2026-12-04T03:00Z"))).toMatchObject({day:"2026-12-04",closed:false});
});
it("caps an abandoned timer at 20h even if the worker is late or the browser was closed",()=>{
 const entry={day:"2026-12-03",startedAt:new Date("2026-12-03T22:30Z"),endedAt:null,seconds:0};
 expect(boundedAdHocEntry(entry,new Date("2026-12-05T15:00Z"))).toEqual({...entry,endedAt:new Date("2026-12-03T23:00Z"),seconds:1800});
 expect(boundedAdHocEntry(entry,new Date("2026-12-03T22:45Z"))).toBe(entry);
});
it("preserves a closed entry's exact recorded duration",()=>{const entry={day:"2026-12-03",startedAt:new Date("2026-12-03T12:00Z"),endedAt:new Date("2026-12-03T12:01Z"),seconds:60};expect(boundedAdHocEntry(entry,new Date("2026-12-04T14:00Z"))).toBe(entry);});
it("switches clients immediately without losing accumulated seconds and stops the previous local clock",()=>{
 const day={day:"2026-12-03",closesAt:"2026-12-03T23:00Z",closed:false,canEdit:true,serverNow:"2026-12-03T12:01Z",clients:[{id:"a",name:"A",team:null,roles:[],seconds:120,startedAt:"2026-12-03T12:00Z",inPortfolio:true},{id:"b",name:"B",team:null,roles:[],seconds:30,startedAt:null,inPortfolio:true}]};
 const result=previewAdHocTimer(day,"b","start",Date.parse("2026-12-03T12:01Z"));expect(result.clients[0]).toMatchObject({seconds:180,startedAt:null});expect(result.clients[1]).toMatchObject({seconds:30,startedAt:"2026-12-03T12:01:00.000Z"});expect(day.clients[0].seconds).toBe(120);
 expect(adHocSeconds({...day.clients[0],startedAt:"2026-12-03T22:59Z"},Date.parse("2026-12-04T15:00Z"),day.closesAt)).toBe(180);
 expect(operationTimerSeconds({activityId:"a",title:"",clientName:"",status:"",seconds:120,startedAt:"2026-12-03T22:59Z",running:true,canPause:true,canResume:true,canComplete:false,closesAt:day.closesAt},Date.parse("2026-12-04T15:00Z"))).toBe(180);
});
