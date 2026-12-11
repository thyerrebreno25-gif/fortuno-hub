import {afterEach,beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({after:vi.fn(),monitor:vi.fn()}));
vi.mock("next/server",async original=>({...await original<typeof import("next/server")>(),after:m.after}));
vi.mock("@/modules/integrations/health-monitor",()=>({processIntegrationMonitoring:m.monitor}));
import {POST} from "./route";
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("CRON_SECRET","test-secret");vi.stubEnv("INTEGRATION_TOKEN_ENCRYPTION_KEY","");vi.stubEnv("GMAIL_TOKEN_ENCRYPTION_KEY","");m.monitor.mockResolvedValue({checked:1,failed:0});});
afterEach(()=>vi.unstubAllEnvs());
it("requires scheduler authorization and defers probes until after response",async()=>{
 for(const authorization of ["","Bearer wrong","Bearer ééé"])expect((await POST(new Request("https://hub.test/api/cron/integration-health",{method:"POST",headers:{authorization}}))).status).toBe(401);
 expect(m.after).not.toHaveBeenCalled();
 const response=await POST(new Request("https://hub.test/api/cron/integration-health",{method:"POST",headers:{authorization:"Bearer test-secret"}}));
 expect(response.status).toBe(202);expect(m.monitor).not.toHaveBeenCalled();await m.after.mock.calls[0][0]();expect(m.monitor).toHaveBeenCalledOnce();
});
it("fails closed with no configured secret",async()=>{vi.stubEnv("CRON_SECRET","");expect((await POST(new Request("https://hub.test",{method:"POST"}))).status).toBe(401);});
