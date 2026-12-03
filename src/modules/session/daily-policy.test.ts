import {it,expect} from "vitest";
import {sessionDay,signedInToday,verifiedTotpToday,verifiedTotpRecently} from "./daily-policy";
it("uses the calendar day in Brasilia instead of elapsed inactivity or UTC midnight",()=>{const late=new Date("2026-11-12T02:59:59Z");expect(sessionDay(late)).toBe("2026-11-11");expect(signedInToday("2026-11-11T03:01:00Z",late)).toBe(true);expect(signedInToday("2026-11-11T03:01:00Z",new Date("2026-11-12T03:00:00Z"))).toBe(false);});
it("rejects missing, invalid and future sign-in timestamps",()=>{const now=new Date("2026-11-11T15:00:00Z");for(const value of [undefined,"oops","2026-11-12T15:00:00Z"])expect(signedInToday(value,now)).toBe(false);});

it("requires a dated verification in this session, not a reusable AAL2 label",()=>{const now=new Date("2026-11-11T15:00:00Z");expect(verifiedTotpToday([{method:"totp",timestamp:now.getTime()/1000}],now)).toBe(true);expect(verifiedTotpToday([{method:"totp",timestamp:1}],now)).toBe(false);expect(verifiedTotpToday(["totp"],now)).toBe(false);});

it("accepts only a recent TOTP timestamp when registering a browser",()=>{const now=new Date("2026-12-03T12:00Z"),seconds=+now/1000;expect(verifiedTotpRecently([{method:"totp",timestamp:seconds-300}],now)).toBe(true);for(const methods of [[{method:"totp",timestamp:seconds-301}],[{method:"password",timestamp:seconds}],[{method:"totp",timestamp:seconds+61}],null])expect(verifiedTotpRecently(methods,now)).toBe(false);});
