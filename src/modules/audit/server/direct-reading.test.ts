import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({collect:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{}}));
vi.mock("./direct-movements",()=>({collectDirectMovements:m.collect}));
import {readDirectAuditStatement} from "./direct-reading";
import {isExactStatement} from "../statement-policy";
beforeEach(()=>m.collect.mockResolvedValue({verified:true,movements:[],historyMovements:[],collectedAt:new Date().toISOString(),trace:Array.from({length:10},(_,i)=>({page:1,control:i>=5})),limitations:["Banco continua sob conferência"]}));
it("accepts a genuinely empty scope only after both API collections are complete",async()=>{const reading=await readDirectAuditStatement("c","2026-12-01","2026-12-15");expect(isExactStatement(reading)).toBe(true);expect(reading.rows).toEqual([]);expect(m.collect).toHaveBeenCalledWith("c","2026-12-01","2026-12-15",expect.objectContaining({verify:true}));expect(isExactStatement({...reading,analysisContext:{}})).toBe(false);});
it("never converts an unfinished diagnostic into a source accepted by AI",async()=>{m.collect.mockResolvedValueOnce({verified:false});await expect(readDirectAuditStatement("c","2026-12-01","2026-12-15")).rejects.toThrow("controle");});
