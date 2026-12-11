vi.mock("@/modules/releases/personal-summary-server",()=>({personalDailySummary:m.personal}));
import {afterEach,beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({personal:vi.fn(),member:vi.fn(),read:vi.fn(),write:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$queryRaw:m.read,$executeRaw:m.write}}));
vi.mock("@/modules/account/server/account-auth",()=>({getAccountMember:m.member}));
import {GET,POST} from "./route";
const request=(body:unknown)=>new Request("https://hub.test/api/releases",{method:"POST",body:JSON.stringify(body)});
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-03T14:00Z"));vi.resetAllMocks();m.member.mockResolvedValue({organizationId:"org",userId:"me",role:"OPERATOR"});m.read.mockResolvedValue([{openedAt:new Date("2026-12-03T12:00Z"),acknowledgedAt:null}]);m.write.mockResolvedValue(1);m.personal.mockResolvedValue({day:"2026-12-02",pending:2});});
afterEach(()=>vi.useRealTimers());
it("freezes the popup at the first visit rather than adding changes after the user started working",async()=>{
 const data=await(await GET(new Request("https://hub.test/api/releases"))).json();expect(data).toMatchObject({day:"2026-12-03",scope:"org:me",to:"2026-12-03T12:00:00.000Z",acknowledged:false});expect(data.releases.some((entry:{id:string})=>entry.id==="2026-12-03-device-and-news")).toBe(false);
 expect(m.read.mock.calls[0].slice(1)).toEqual(["org","me","2026-12-03",expect.any(Date)]);
});
it("honors a completed receipt across devices without hiding the permanent history",async()=>{
 m.read.mockResolvedValue([{openedAt:new Date("2026-12-03T12:00Z"),acknowledgedAt:new Date()}]);expect((await(await GET(new Request("https://hub.test/api/releases"))).json()).acknowledged).toBe(true);
 m.read.mockClear();const history=await GET(new Request("https://hub.test/api/releases?history=1"));expect(history.status).toBe(200);expect((await history.json()).releases.length).toBeGreaterThan(1);expect(m.read).not.toHaveBeenCalled();expect(history.headers.get("cache-control")).toBe("private, no-store");
});
it("closes only an existing receipt for the authenticated member, ignoring a supplied user/organization",async()=>{
 expect((await POST(request({day:"2026-12-03",userId:"other",organizationId:"other"}))).status).toBe(200);expect(m.write.mock.calls[0].slice(1)).toEqual(["org","me","2026-12-03"]);
 m.write.mockResolvedValue(0);expect((await POST(request({day:"2026-12-03"}))).status).toBe(409);expect((await POST(request({day:"bad"}))).status).toBe(400);
});
it.each([null,{role:"CLIENT"}])("keeps receipt and history access within authenticated staff",async member=>{
 m.member.mockResolvedValue(member);expect((await GET(new Request("https://hub.test/api/releases?history=1"))).status).toBe(403);expect((await POST(request({day:"2026-12-03"}))).status).toBe(403);expect(m.read).not.toHaveBeenCalled();expect(m.write).not.toHaveBeenCalled();
});

it('uses only the authenticated user for the personal summary and skips it after acknowledgement',async()=>{const response=await GET(new Request('https://hub.test/api/releases?userId=other'));expect((await response.json()).personal).toMatchObject({pending:2});expect(m.personal.mock.calls[0].slice(0,3)).toEqual(['org','me','2026-12-03']);m.personal.mockClear();m.read.mockResolvedValue([{openedAt:new Date('2026-12-03T12:00Z'),acknowledgedAt:new Date()}]);await GET(new Request('https://hub.test/api/releases'));expect(m.personal).not.toHaveBeenCalled();});
