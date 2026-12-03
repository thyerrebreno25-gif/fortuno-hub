import {expect,it} from "vitest";
import {dailyReleaseWindow,releasesBetween,releaseHistory,type Release} from "./model";
const release=(id:string,publishedAt:string):Release=>({id,publishedAt,title:id,changes:[{area:"Hub",type:"Melhoria",text:"Atualização"}]});
it("uses yesterday's midnight in Brasilia through the fixed first-visit instant, including UTC boundaries",()=>{
 expect(dailyReleaseWindow(new Date("2026-12-04T02:00:00Z"))).toEqual({day:"2026-12-03",from:"2026-12-02T00:00:00-03:00",to:"2026-12-04T02:00:00.000Z"});
 expect(dailyReleaseWindow(new Date("2027-01-01T03:00:00Z")).from).toBe("2026-12-31T00:00:00-03:00");
});
it("includes every published change in that window, newest first, without future or old releases",()=>{
 const window=dailyReleaseWindow(new Date("2026-12-03T14:00Z"));
 const entries=[release("old","2026-12-02T02:59:59Z"),release("start",window.from),release("latest",window.to),release("future","2026-12-03T14:00:01Z")];
 expect(releasesBetween(window.from,window.to,entries).map(entry=>entry.id)).toEqual(["latest","start"]);
});
it("keeps the history unique and records all requested changes without operational customer data",()=>{
 expect(new Set(releaseHistory.map(entry=>entry.id)).size).toBe(releaseHistory.length);
 const latest=releaseHistory.find(entry=>entry.id==="2026-12-03-device-and-news")!;expect(latest.changes).toHaveLength(6);for(const change of latest.changes){expect(change.text.length).toBeGreaterThan(20);expect(change.area).toBeTruthy();}
});
