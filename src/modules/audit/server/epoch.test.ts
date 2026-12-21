import {expect,it,vi} from "vitest";
vi.mock("@/lib/prisma",()=>({prisma:{}}));
import {guardAuditGeneration} from "./epoch";
it("fences an individual analysis which started before the organization was reset",async()=>{const tx={$executeRaw:vi.fn(),$queryRaw:vi.fn().mockResolvedValue([{generation:3}])};await expect(guardAuditGeneration(tx as never,"org",2)).rejects.toThrow("zerada");await expect(guardAuditGeneration(tx as never,"org",3)).resolves.toBeUndefined();expect(tx.$executeRaw.mock.calls[0][1]).toBe("audit-organization:org");});
