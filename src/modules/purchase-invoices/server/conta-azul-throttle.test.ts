import {beforeEach,expect,it,vi} from "vitest";
const query=vi.hoisted(()=>vi.fn());vi.mock("@/lib/prisma",()=>({prisma:{$queryRaw:query}}));
import {contaAzulRetryMilliseconds,postponeContaAzul,reserveContaAzulSlot} from "./conta-azul-throttle";
beforeEach(()=>vi.resetAllMocks());
it("respects the full Retry-After delay rather than clipping a 60-second provider cooldown to 5 seconds",()=>{
 expect(contaAzulRetryMilliseconds("60")).toBe(60000);expect(contaAzulRetryMilliseconds(null)).toBe(60000);expect(contaAzulRetryMilliseconds("invalid")).toBe(60000);const now=Date.parse("2026-12-22T12:00:00Z");expect(contaAzulRetryMilliseconds("Tue, 22 Dec 2026 12:01:00 GMT",now)).toBe(60000);
});
it("persists per-ERP slots and yields long waits without sending another request",async()=>{
 query.mockResolvedValue([{waitMs:45000,nextAllowedAt:new Date(Date.now()+45000),providerRetryAt:null,reservationId:null}]);await expect(reserveContaAzulSlot("tenant")).rejects.toMatchObject({status:503,code:"ca_hub_queue_wait",source:"HUB_QUEUE",retryAt:expect.any(Date)});expect(query.mock.calls[0][1]).toBe("tenant");
});
it("shares a provider cooldown and keeps the actual next-attempt timestamp",async()=>{
 const next=new Date(Date.now()+90000);query.mockResolvedValue([{providerRetryAt:next}]);const error=await postponeContaAzul("tenant","60");expect(error.retryAt).toEqual(next);expect(error.source).toBe("PROVIDER");expect(error.message).toContain("Conta Azul");expect(query.mock.calls[0][1]).toBe("tenant");
});
it("does not reserve a request that was cancelled before entering the queue",async()=>{
 const controller=new AbortController();controller.abort();await expect(reserveContaAzulSlot("tenant",controller.signal)).rejects.toBeDefined();expect(query).not.toHaveBeenCalled();
});
