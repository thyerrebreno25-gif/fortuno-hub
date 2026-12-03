import {expect,it} from "vitest";
import {activityFilterValues} from "./activity-filter-values";
it("accepts repeated selections, deduplicates and retains legacy CSV IDs",()=>{
 const query=new URLSearchParams("clientId=a,b&clientId=b&clientId=c&priority=HIGH&priority=CRITICAL");
 expect(activityFilterValues(query,"clientId")).toEqual(["a","b","c"]);
 expect(activityFilterValues(query,"priority")).toEqual(["HIGH","CRITICAL"]);
 expect(activityFilterValues(query,"processId")).toEqual([]);
});
it("keeps team names containing commas intact",()=>{
 const query=new URLSearchParams();query.append("team","Operação, Financeiro");query.append("team","Elite do Fluxo");
 expect(activityFilterValues(query,"team")).toEqual(["Operação, Financeiro","Elite do Fluxo"]);
});
it("rejects invalid enums and excessive values before querying",()=>{
 for(const [key,value] of [["priority","URGENT"],["cluster","D"],["clientId","x".repeat(181)]] as const)expect(()=>activityFilterValues(new URLSearchParams({[key]:value}),key)).toThrow();
 const query=new URLSearchParams();for(let i=0;i<501;i++)query.append("clientId",String(i));expect(()=>activityFilterValues(query,"clientId")).toThrow();
});
