import {createHmac} from "node:crypto";
import {afterAll,beforeAll,expect,it} from "vitest";
import {createDailyMfaToken,verifyDailyMfaToken,readDailyMfaGrant,DAILY_MFA_COOKIE_MAX_AGE_SECONDS} from "./daily-mfa";
const previous=process.env.SUPABASE_SERVICE_ROLE_KEY;
beforeAll(()=>{process.env.SUPABASE_SERVICE_ROLE_KEY="unit-test-signing-secret-no-production-value";});
afterAll(()=>{if(previous===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=previous;});
const binding={deviceId:"device_abcdefghijklmnopqrstuvwxyz012345",userAgent:"Browser A"},start=new Date("2026-12-03T12:00:00Z");
it("survives day and week boundaries but expires exactly seven elapsed days after verification",async()=>{
 const token=await createDailyMfaToken("u",binding,start);
 expect(await verifyDailyMfaToken(token,"u",binding,new Date("2026-12-04T03:00:00Z"))).toBe(true);
 expect(await verifyDailyMfaToken(token,"u",binding,new Date(+start+7*86400000-1000))).toBe(true);
 expect(await verifyDailyMfaToken(token,"u",binding,new Date(+start+7*86400000))).toBe(false);
 expect(DAILY_MFA_COOKIE_MAX_AGE_SECONDS).toBe(604800);
});
it("binds the signed grant to the user, secret device cookie and browser, with no avatar-based authorization",async()=>{
 const token=await createDailyMfaToken("u",binding,start);
 for(const [user,device] of [["other",binding],["u",{...binding,deviceId:"different_abcdefghijklmnopqrstuvwxyz"}],["u",{...binding,userAgent:"Browser B"}],["u",{...binding,deviceId:undefined}]] as const)expect(await verifyDailyMfaToken(token,user,device,start)).toBe(false);
});
it("rejects tampering, malformed tokens, old daily grants and future-dated verification",async()=>{
 const token=await createDailyMfaToken("u",binding,start);
 for(const value of [undefined,"invalid",token+"x",token+".extra"])expect(await verifyDailyMfaToken(value,"u",binding,start)).toBe(false);
 const future=await createDailyMfaToken("u",binding,new Date(+start+120000));expect(await verifyDailyMfaToken(future,"u",binding,start)).toBe(false);
 const payload=JSON.parse(Buffer.from(token.split(".")[0],"base64url").toString());expect(payload.version).toBe(2);expect(payload.deviceId).toBeUndefined();expect(payload.deviceHash).toBeTruthy();
});
it("reading a remembered device never slides the expiration deadline",async()=>{
 const token=await createDailyMfaToken("u",binding,start),later=new Date(+start+6*86400000);
 const grant=await readDailyMfaGrant(token,"u",binding,later);expect(grant?.expiresAt).toBe(Math.floor(+start/1000)+604800);
});

it("does not carry a legacy daily authorization over to device trust",async()=>{const payload=Buffer.from(JSON.stringify({version:1,userId:"u",day:"2026-12-03",issuedAt:+start/1000,expiresAt:+start/1000+36*3600})).toString("base64url"),signature=createHmac("sha256",process.env.SUPABASE_SERVICE_ROLE_KEY!).update(payload).digest("base64url");expect(await verifyDailyMfaToken(payload+"."+signature,"u",binding,start)).toBe(false);});
