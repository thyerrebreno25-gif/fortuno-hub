import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {acknowledgeRelease,markLocalReleaseReceipt,readLocalReleaseReceipt,releaseReceiptKey} from "./receipt-client";
const storage=new Map<string,string>();
beforeEach(()=>{storage.clear();vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key)||null,setItem:(key:string,value:string)=>storage.set(key,value)});});
afterEach(()=>vi.unstubAllGlobals());
it("records an immediate dismissal separately for each organization, account and date",()=>{
 markLocalReleaseReceipt("org:user","2026-12-03","pending");
 expect(readLocalReleaseReceipt("org:user","2026-12-03")).toBe("pending");expect(readLocalReleaseReceipt("org:other","2026-12-03")).toBeNull();expect(readLocalReleaseReceipt("other:user","2026-12-03")).toBeNull();expect(readLocalReleaseReceipt("org:user","2026-12-04")).toBeNull();
 expect(releaseReceiptKey("org:user","2026-12-03")).toBe("fortuno:release-ack:org:user:2026-12-03");
});
it("does not prevent work when browser storage or the network is unavailable",async()=>{
 vi.stubGlobal("localStorage",{getItem:()=>{throw Error("disabled");},setItem:()=>{throw Error("disabled");}});expect(()=>markLocalReleaseReceipt("org:user","2026-12-03","pending")).not.toThrow();expect(readLocalReleaseReceipt("org:user","2026-12-03")).toBeNull();
 vi.stubGlobal("fetch",vi.fn().mockRejectedValue(Error("offline")));expect(await acknowledgeRelease("2026-12-03")).toBe(false);
});
it("persists just the selected day and keeps the acknowledgement alive through normal navigation",async()=>{
 const send=vi.fn().mockResolvedValue({ok:true});vi.stubGlobal("fetch",send);expect(await acknowledgeRelease("2026-12-03")).toBe(true);
 expect(send).toHaveBeenCalledWith("/api/releases",{method:"POST",headers:{"Content-Type":"application/json"},body:'{"day":"2026-12-03"}',keepalive:true});
});
