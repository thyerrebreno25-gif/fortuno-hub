import {expect,it,vi} from "vitest";
// @ts-expect-error Native ESM deployment helper.
import {databaseSetupTransaction} from "./database-setup-retry.mjs";
it.each(["40P01","40001","55P03"])("rolls back and replays the complete transaction for %s",async code=>{
 const query=vi.fn().mockResolvedValue({}),wait=vi.fn().mockResolvedValue(undefined);
 const work=vi.fn().mockRejectedValueOnce(Object.assign(Error("contention"),{code})).mockResolvedValueOnce(undefined);
 await databaseSetupTransaction({query},work,{wait});
 expect(query.mock.calls.map(([sql])=>sql)).toEqual(["BEGIN","ROLLBACK","BEGIN","COMMIT"]);expect(work).toHaveBeenCalledTimes(2);expect(wait).toHaveBeenCalledWith(1000);
});
it("limits retries and preserves the real failure when contention persists",async()=>{
 const query=vi.fn().mockResolvedValue({}),wait=vi.fn().mockResolvedValue(undefined),error=Object.assign(Error("deadlock"),{code:"40P01"});
 const work=vi.fn().mockRejectedValue(error);
 await expect(databaseSetupTransaction({query},work,{wait})).rejects.toBe(error);
 expect(work).toHaveBeenCalledTimes(3);expect(query.mock.calls.map(([sql])=>sql)).not.toContain("COMMIT");expect(wait.mock.calls.map(([ms])=>ms)).toEqual([1000,2000]);
});
it("fails immediately for errors that cannot be repaired by a retry",async()=>{
 const query=vi.fn().mockResolvedValue({}),wait=vi.fn(),error=Object.assign(Error("invalid migration"),{code:"42601"}),work=vi.fn().mockRejectedValue(error);
 await expect(databaseSetupTransaction({query},work,{wait})).rejects.toBe(error);expect(work).toHaveBeenCalledOnce();expect(wait).not.toHaveBeenCalled();
});
it("does not retry on an uncertain connection when rollback itself fails",async()=>{
 const query=vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(Error("connection lost")),work=vi.fn().mockRejectedValue(Object.assign(Error("deadlock"),{code:"40P01"}));
 await expect(databaseSetupTransaction({query},work,{wait:vi.fn()})).rejects.toThrow("connection lost");expect(work).toHaveBeenCalledOnce();
});
