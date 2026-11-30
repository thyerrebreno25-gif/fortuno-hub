import {expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({find:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{operationHoliday:{findMany:m.find}}}));
import {serviceCalendar} from "./business-clock-server";
import {serviceCountingStart} from "./business-clock";
it("scopes custom closures by organization, preserves defaults and avoids repeating calendar reads",async()=>{
 m.find.mockResolvedValueOnce([{date:new Date("2027-05-28T12:00Z")}]).mockResolvedValueOnce([]);
 const a=await serviceCalendar("calendar-org-a"),again=await serviceCalendar("calendar-org-a"),b=await serviceCalendar("calendar-org-b");
 expect(again).toBe(a);expect(m.find).toHaveBeenCalledTimes(2);
 expect(m.find.mock.calls.map(call=>call[0].where)).toEqual([{organizationId:"calendar-org-a"},{organizationId:"calendar-org-b"}]);
 expect(serviceCountingStart("2027-05-27T12:00:00-03:00",a).toISOString()).toBe("2027-05-31T11:30:00.000Z");
 expect(serviceCountingStart("2027-05-27T12:00:00-03:00",b).toISOString()).toBe("2027-05-28T11:30:00.000Z");
});
