import {expect,it,vi} from "vitest";
vi.mock("@/lib/prisma",()=>({prisma:{}}));vi.mock("./batch-store",()=>({createAuditBatch:vi.fn()}));vi.mock("./batch-access",()=>({auditBatchClients:vi.fn()}));vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:vi.fn()}));
import {freshPreparedReading,preparedBaseKey} from "./preparation";
import type {PilotReading} from "./pilot-reading";
it("reuses only a complete base up to five minutes old and rejects invalid/future timestamps",()=>{
 const now=Date.parse("2026-12-21T15:00:00Z"),base={verified:true,readAt:"2026-12-21T14:55:00Z"} as PilotReading;
 expect(freshPreparedReading(base,now)).toBe(true);expect(freshPreparedReading({...base,readAt:"2026-12-21T14:54:59Z"},now)).toBe(false);
 for(const readAt of ["invalid","2026-12-21T15:01:00Z"])expect(freshPreparedReading({...base,readAt},now)).toBe(false);expect(freshPreparedReading({...base,verified:false},now)).toBe(false);
});
it("isolates preparation by client, period, comparison window and analysis version",()=>{const key=preparedBaseKey("one","2026-11-01","2026-11-30",3);expect(preparedBaseKey("two","2026-11-01","2026-11-30",3)).not.toBe(key);expect(preparedBaseKey("one","2026-10-01","2026-10-31",3)).not.toBe(key);expect(preparedBaseKey("one","2026-11-01","2026-11-30",6)).not.toBe(key);});
