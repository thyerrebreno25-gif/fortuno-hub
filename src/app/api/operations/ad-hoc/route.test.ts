import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),day:vi.fn(),summary:vi.fn(),change:vi.fn()}));
vi.mock("@/modules/operations/auth",()=>({getOperationMember:m.member}));
vi.mock("@/modules/operations/ad-hoc-server",()=>({getAdHocDay:m.day,getAdHocSummary:m.summary,changeAdHocTimer:m.change,AdHocError:class extends Error{constructor(message:string,public status:number){super(message);}}}));
import {GET,POST} from "./route";
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({userId:"actual",organizationId:"org"});m.day.mockResolvedValue({day:"2026-12-03",clients:[]});m.change.mockResolvedValue({day:"2026-12-03"});});
it("requires operations permission for both reads and writes",async()=>{m.member.mockResolvedValue(null);expect((await GET(new Request("https://hub.test/api/operations/ad-hoc"))).status).toBe(403);expect((await POST(new Request("https://hub.test/api/operations/ad-hoc",{method:"POST",body:'{}'}))).status).toBe(403);expect(m.day).not.toHaveBeenCalled();});
it("uses private caching and ignores user or organization identifiers in the submitted body",async()=>{const response=await POST(new Request("https://hub.test/api/operations/ad-hoc",{method:"POST",body:JSON.stringify({clientId:"c",action:"start",userId:"other",organizationId:"other"})}));expect(response.headers.get("cache-control")).toBe("private, no-store");expect(m.change).toHaveBeenCalledWith({userId:"actual",organizationId:"org"},"c","start");});
it("validates action and client before invoking the timer mutation",async()=>{expect((await POST(new Request("https://hub.test/api/operations/ad-hoc",{method:"POST",body:JSON.stringify({clientId:"c",action:"delete"})}))).status).toBe(400);expect(m.change).not.toHaveBeenCalled();});
