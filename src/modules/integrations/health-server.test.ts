import {beforeEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({email:vi.fn(),states:vi.fn(),state:vi.fn(),raw:vi.fn(),whatsapp:vi.fn(),ca:vi.fn(),calendar:vi.fn(),events:vi.fn(),notion:vi.fn(),fathom:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{emailConnection:{findMany:m.email},managementSyncState:{findMany:m.states,findUnique:m.state},$queryRaw:m.raw,whatsAppConnection:{findUnique:m.whatsapp},contaAzulConnection:{findMany:m.ca},googleCalendarConnection:{findMany:m.calendar},teamCalendarEvent:{groupBy:m.events},notionConnection:{findUnique:m.notion},fathomConnection:{findMany:m.fathom}}}));
import {collectIntegrationHealth} from "./health-server";
const now=new Date("2026-12-11T14:00:00Z");
beforeEach(()=>{vi.resetAllMocks();for(const mock of [m.email,m.states,m.raw,m.ca,m.calendar,m.events,m.fathom])mock.mockResolvedValue([]);for(const mock of [m.state,m.whatsapp,m.notion])mock.mockResolvedValue(null);});
it("reads all organization connections using explicit status-only projections",async()=>{
 m.email.mockResolvedValue([{id:"mail",email:"box@example.com",active:true,lastSyncAt:now,createdAt:now,watchExpiresAt:new Date(+now+3600000)}]);
 const result=await collectIntegrationHealth("org",now);expect(result.items.find(i=>i.id==="gmail:mail")?.status).toBe("HEALTHY");
 for(const mock of [m.email,m.whatsapp,m.ca,m.calendar,m.events,m.notion,m.fathom])expect(mock.mock.calls[0][0].where.organizationId).toBe("org");
 for(const mock of [m.email,m.whatsapp,m.ca,m.calendar,m.notion,m.fathom])expect(JSON.stringify(mock.mock.calls[0][0].select)).not.toMatch(/encrypted|token|secret/i);
 expect(result.items.some(i=>i.id==="transactional-email")).toBe(true);
 expect(result.items.find(i=>i.id==="notion")?.href).toBe("/integracoes/notion");
});
it("isolates provider query failures instead of claiming recovery or blocking other status cards",async()=>{
 m.email.mockRejectedValue(Error("database SECRET"));const result=await collectIntegrationHealth("org",now);
 expect(result.items.find(i=>i.id==="gmail")?.status).toBe("UNKNOWN");expect(result.items.find(i=>i.id==="database")?.status).toBe("HEALTHY");
 expect(JSON.stringify(result)).not.toContain("SECRET");expect(result.items.find(i=>i.id==="reports")?.status).toBe("NOT_CONFIGURED");
});

it("monitors each squad delivery independently from management reports",async()=>{
 m.raw.mockImplementation(async (sql:{strings:string[]})=>sql.strings.join("").includes('FROM "OperatorTeamReportConfig"')?[{team:"Elite do Fluxo",revision:"rev",enabled:true,updatedAt:new Date("2026-12-10T12:00Z"),spaceName:"spaces/team",configuredById:"master",destinationName:"Grupo EDF",status:"CONNECTED",delivery:{day:"2026-12-11",status:"FAILED",sentAt:null,lastError:"Falha"}}]:[]);
 const result=await collectIntegrationHealth("org",new Date("2026-12-11T16:20Z"));
 expect(result.items.find(i=>i.id==="team-reports:Elite do Fluxo")).toMatchObject({status:"ERROR",account:"Grupo EDF",critical:true});
 expect(JSON.stringify(m.raw.mock.calls)).toContain("org");
});

it("alerts on unpreserved or delayed media and scopes the queue to the organization",async()=>{
 m.raw.mockImplementation(async(sql:{strings:string[];values:unknown[]})=>{if(sql.strings.join("").includes('FROM "WhatsAppMediaArchive"')){expect(sql.values).toContain("org");return [{saved:25,pending:2,failed:1,lagging:1,confirmedAt:now}];}return [];});
 const result=await collectIntegrationHealth("org",now);expect(result.items.find(i=>i.id==="whatsapp-media")).toMatchObject({status:"ERROR",critical:true,href:"/whatsapp"});expect(result.items.find(i=>i.id==="whatsapp-media")?.detail).toContain("25 arquivos preservados");
});
