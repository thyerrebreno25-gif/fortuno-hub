import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({query:vi.fn(),execute:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$queryRaw:m.query,$executeRaw:m.execute}}));
import {runMediaArchiveBatch} from "./media-archive-lease";
beforeEach(()=>{vi.resetAllMocks();m.execute.mockResolvedValue(1);});
it("skips a competing batch while the global lease is held",async()=>{
 m.query.mockResolvedValue([]);const work=vi.fn();await runMediaArchiveBatch(work);expect(work).not.toHaveBeenCalled();expect(m.execute).not.toHaveBeenCalled();
});
it("releases only the lease acquired by this worker, including on failure",async()=>{
 m.query.mockResolvedValue([{id:"whatsapp-media-archive-worker"}]);const now=new Date("2026-12-13T12:00:00Z");
 await expect(runMediaArchiveBatch(async()=>{throw Error("failed");},now)).rejects.toThrow("failed");
 const sql=m.execute.mock.calls[0][0];expect(sql.values).toContain(now);expect(sql.values).toContainEqual(new Date(+now+120000));expect(sql.strings.join("")).toContain('"lastStartedAt"=');
});
