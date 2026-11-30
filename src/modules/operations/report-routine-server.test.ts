import {expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("./timer-server",()=>({OperationTimerError:class extends Error{constructor(message:string,public status:number){super(message);}}}));
import {defaultReportOwner} from "./report-routine-server";
it("scopes the audit lookup and validates membership before using its responsible",async()=>{
 const findMany=vi.fn().mockResolvedValue([{clientId:"client",responsibleId:"auditor",process:{name:"Auditoria Quinzenal"}}]);
 const findFirst=vi.fn().mockResolvedValue({userId:"auditor"});const db={operationClientProcess:{findMany},organizationMember:{findFirst}} as never;
 expect(await defaultReportOwner(db,"org","client")).toBe("auditor");
 expect(findMany.mock.lastCall![0].where).toEqual({clientId:"client",active:true,client:{organizationId:"org"}});
 expect(findFirst.mock.lastCall![0].where).toEqual({organizationId:"org",userId:"auditor",role:{not:"CLIENT"}});
 findFirst.mockResolvedValue(null);expect(await defaultReportOwner(db,"org","client")).toBeNull();
});
