import {beforeEach,afterEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({after:vi.fn(),run:vi.fn().mockResolvedValue({processed:1})}));
vi.mock("next/server",async original=>({...await original<typeof import("next/server")>(),after:m.after}));vi.mock("@/modules/audit/server/batch-worker",()=>({runAuditBatchWorker:m.run}));
import {POST} from "./route";
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("CRON_SECRET","test-only");vi.stubEnv("INTEGRATION_TOKEN_ENCRYPTION_KEY","");vi.stubEnv("GMAIL_TOKEN_ENCRYPTION_KEY","");});afterEach(()=>vi.unstubAllEnvs());
it("rejects unauthenticated execution and missing credentials",async()=>{for(const auth of ["","Bearer wrong","Bearer ééé"]){expect((await POST(new Request("https://hub.test/api/cron/audit",{method:"POST",headers:{authorization:auth}}))).status).toBe(401);}expect(m.after).not.toHaveBeenCalled();vi.stubEnv("CRON_SECRET","");expect((await POST(new Request("https://hub.test/api/cron/audit",{method:"POST"}))).status).toBe(401);});
it("acknowledges the trigger then processes the persisted queue independently",async()=>{expect((await POST(new Request("https://hub.test/api/cron/audit",{method:"POST",headers:{authorization:"Bearer test-only"}}))).status).toBe(202);expect(m.run).not.toHaveBeenCalled();await m.after.mock.calls[0][0]();expect(m.run).toHaveBeenCalledOnce();});
