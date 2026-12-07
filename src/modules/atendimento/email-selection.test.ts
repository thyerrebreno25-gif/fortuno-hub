import {expect,it} from "vitest";
import {draggedEmailIds,parseDraggedEmails,pruneEmailSelection} from "./email-selection";
it("drags the selected set only when the dragged email belongs to it",()=>{
 expect(draggedEmailIds("a",["a","b"])).toEqual(["a","b"]);expect(draggedEmailIds("c",["a","b"])).toEqual(["c"]);
});
it("accepts a bounded drop payload without using labels as identity",()=>{expect(parseDraggedEmails('["a","b"]')).toEqual(["a","b"]);});
it.each(['not-json','[]','["a","a"]','[null]','[""]',JSON.stringify(Array.from({length:101},(_,i)=>"id"+i))])("rejects invalid drop data %s",value=>{expect(parseDraggedEmails(value)).toBeNull();});
it("removes emails no longer in the current page while keeping a stable unchanged selection",()=>{
 const selected=["a","b"];expect(pruneEmailSelection(selected,[{id:"b"}])).toEqual(["b"]);expect(pruneEmailSelection(selected,[{id:"a"},{id:"b"}])).toBe(selected);
});
