import {expect,it} from "vitest";
import {gmailHealth,reportHealth,type DeliveryHealthInput} from "./health-model";
const now=new Date("2026-12-11T16:15:00Z");
const gmail={active:true,lastSyncAt:new Date(+now-60000),createdAt:new Date(+now-86400000),watchExpiresAt:new Date(+now+3600000)};
it("detects stopped Gmail even when its account is marked connected",()=>{
 expect(gmailHealth({...gmail,lastSyncAt:new Date(+now-8*60000)},now).status).toBe("ERROR");
 expect(gmailHealth({...gmail,lastError:"autorização recusada"},now)).toMatchObject({status:"ERROR",detail:expect.stringContaining("Reconecte")});
 expect(gmailHealth(gmail,now).status).toBe("HEALTHY");
});
it("does not call disabled mailboxes failures or conflate watch expiry with stopped polling",()=>{
 expect(gmailHealth({...gmail,active:false},now).status).toBe("PAUSED");
 expect(gmailHealth({...gmail,watchExpiresAt:null},now).status).toBe("WARNING");
 expect(gmailHealth({...gmail,lastSyncAt:null,createdAt:now},now).status).toBe("WARNING");
});
const config:DeliveryHealthInput={kind:"GENERAL",enabled:true,spaceName:"spaces/test",updatedAt:new Date("2026-12-01T12:00:00Z"),connectionStatus:"CONNECTED"};
it.each(["GENERAL","SERVICE"] as const)("requires actual delivery for %s after its deadline",kind=>{
 const input={...config,kind};
 expect(reportHealth(input,now).status).toBe("ERROR");
 const day=kind==="GENERAL"?"2026-12-10":"2026-12-11";
 expect(reportHealth({...input,delivery:{day,status:"SENT",sentAt:now,lastError:null}},now).status).toBe("HEALTHY");
 expect(reportHealth({...input,delivery:{day:"2026-12-09",status:"SENT",sentAt:now,lastError:null}},now).status).toBe("ERROR");
 expect(reportHealth({...input,delivery:{day,status:"FAILED",sentAt:null,lastError:"provider error"}},now).status).toBe("ERROR");
});
it("respects weekdays, 10-minute grace and configurations activated after the cutoff",()=>{
 expect(reportHealth({...config,updatedAt:new Date("2026-12-11T10:00:00Z")},new Date("2026-12-11T11:09:59Z")).status).toBe("HEALTHY");
 expect(reportHealth(config,new Date("2026-12-11T11:10:00Z")).status).toBe("ERROR");
 expect(reportHealth({...config,delivery:{day:"2026-12-10",status:"SENT",sentAt:now,lastError:null}},new Date("2026-12-12T16:00:00Z")).status).toBe("HEALTHY");
 expect(reportHealth(config,new Date("2026-12-12T16:00:00Z")).status).toBe("ERROR");
 expect(reportHealth({...config,updatedAt:new Date("2026-12-11T14:00:00Z")},now).status).toBe("HEALTHY");
});
it("distinguishes paused reports, revoked authorization and a failed destination check",()=>{
 expect(reportHealth({...config,enabled:false},now).status).toBe("PAUSED");
 expect(reportHealth({...config,connectionStatus:"RECONNECT"},now).status).toBe("ERROR");
 expect(reportHealth({...config,probeError:"unavailable"},now).status).toBe("ERROR");
});

it("treats a future email start as a planned pause and allows a first-poll grace period",()=>{const start=new Date(+now+60000);expect(gmailHealth({...gmail,lastSyncAt:new Date(0),receivingStartsAt:start},now).status).toBe("PAUSED");expect(gmailHealth({...gmail,lastSyncAt:new Date(0),receivingStartsAt:new Date(+now-60000)},now).status).toBe("WARNING");});
