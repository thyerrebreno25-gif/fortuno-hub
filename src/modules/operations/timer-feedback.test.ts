import {expect,it} from "vitest";
import {activityTimerSnapshot,confirmActivityTimer,previewActivityTimer,previewTimerSnapshot} from "./timer-feedback";
const start="2026-12-03T12:00:00Z",stop="2026-12-03T12:02:00Z";
const activity={id:"task",title:"Conferir",status:"OPEN",client:{name:"Cliente"},timeEntries:[{id:"old",userId:"me",startedAt:start,endedAt:start,seconds:60}]};
it("starts immediately without duplicating a running entry, then uses the server start timestamp",()=>{
 const preview=previewActivityTimer(activity,"me","start",start);expect(preview.status).toBe("IN_PROGRESS");expect(preview.timeEntries).toHaveLength(2);
 expect(previewActivityTimer(preview,"me","start",stop).timeEntries).toHaveLength(2);
 const confirmed=confirmActivityTimer(preview,"me",{id:"server",userId:"me",startedAt:"2026-12-03T12:00:01Z",endedAt:null,seconds:0});
 expect(confirmed.timeEntries.map(entry=>entry.id)).toEqual(["old","server"]);expect(activityTimerSnapshot(confirmed,"me").seconds).toBe(60);
});
it("pauses the visual clock immediately and preserves accumulated time",()=>{
 const running=previewActivityTimer(activity,"me","start",start),paused=previewActivityTimer(running,"me","stop",stop);
 expect(paused.status).toBe("PAUSED");expect(activityTimerSnapshot(paused,"me")).toMatchObject({running:false,seconds:180,startedAt:null});
 const snapshot=activityTimerSnapshot(running,"me"),stopped=previewTimerSnapshot(snapshot,"stop",Date.parse(stop));
 expect(stopped).toMatchObject({running:false,seconds:180,status:"PAUSED"});
 expect(previewTimerSnapshot(stopped,"start",Date.parse(stop))).toMatchObject({running:true,seconds:180,status:"IN_PROGRESS"});
});
it("does not change another collaborator's entries or the original activity",()=>{
 const other={id:"other",userId:"other",startedAt:start,endedAt:null,seconds:0};
 const original={...activity,status:"IN_PROGRESS",timeEntries:[other]};
 const paused=previewActivityTimer(original,"me","stop",stop);expect(paused.timeEntries[0]).toBe(other);expect(paused.status).toBe("IN_PROGRESS");expect(original.timeEntries).toEqual([other]);
});
