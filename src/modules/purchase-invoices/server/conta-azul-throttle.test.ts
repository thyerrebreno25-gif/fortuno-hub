import {beforeEach,expect,it,vi} from "vitest";
const query=vi.hoisted(()=>vi.fn());vi.mock("@/lib/prisma",()=>({prisma:{$queryRaw:query}}));
import {contaAzulRetryMilliseconds,postponeContaAzul,reserveContaAzulSlot} from "./conta-azul-throttle";
beforeEach(()=>vi.resetAllMocks());
it("respects the full Retry-After delay rather than clipping a 60-second provider cooldown to 5 seconds",()=>{
 expect(contaAzulRetryMilliseconds("60")).toBe(60000);expect(contaAzulRetryMilliseconds(null)).toBe(60000);expect(contaAzulRetryMilliseconds("invalid")).toBe(60000);const now=Date.parse("2026-12-22T12:00:00Z");expect(contaAzulRetryMilliseconds("Tue, 22 Dec 2026 12:01:00 GMT",now)).toBe(60000);
});
it("persists per-ERP slots and yields long waits without sending another request",async()=>{
 query.mockResolvedValue([{waitMs:45000}]);await expect(reserveContaAzulSlot("tenant")).rejects.toMatchObject({status:429,code:"too_many_requests",retryAt:expect.any(Date)});expect(query.mock.calls[0][1]).toBe("tenant");
});
it("shares a provider cooldown and keeps the actual next-attempt timestamp",async()=>{
 const next=new Date(Date.now()+90000);query.mockResolvedValue([{nextAllowedAt:next}]);const error=await postponeContaAzul("tenant","60");expect(error.retryAt).toEqual(next);expect(error.message).toContain("Conta Azul");expect(query.mock.calls[0][1]).toBe("tenant");
});
it("does not reserve a request that was cancelled before entering the queue",async()=>{
 const controller=new AbortController();controller.abort();await expect(reserveContaAzulSlot("tenant",controller.signal)).rejects.toBeDefined();expect(query).not.toHaveBeenCalled();
});
