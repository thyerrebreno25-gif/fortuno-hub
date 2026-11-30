import {expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),find:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{operationHoliday:{findMany:m.find}}}));
vi.mock("@/modules/operations/auth",()=>({getOperationMember:m.member,canManageOperations:()=>true}));
import {GET} from "./route";
it("lists the full requested DF calendar and merges custom dates without modifying records",async()=>{
 m.member.mockResolvedValue({organizationId:"org"});m.find.mockResolvedValue([{id:"custom",date:new Date("2027-05-28T12:00Z"),name:"Recesso da equipe"}]);
 const result=await (await GET()).json();expect(result.holidays).toHaveLength(1);
 expect(result.serviceCalendar).toMatchObject({region:"DF",openingTime:"08:30",from:"2026-12-01",to:"2027-12-31"});
 expect(result.serviceCalendar.nonWorkingDays).toHaveLength(129);expect(m.find.mock.lastCall![0].where).toEqual({organizationId:"org"});
 m.member.mockResolvedValue(null);expect((await GET()).status).toBe(401);expect(m.find).toHaveBeenCalledTimes(1);
});
