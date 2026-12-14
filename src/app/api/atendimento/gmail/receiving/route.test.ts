import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),connections:vi.fn(),upsert:vi.fn(),lease:vi.fn(),save:vi.fn(),state:vi.fn()}));
vi.mock("@/modules/atendimento/auth",()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:(run:(tx:unknown)=>unknown)=>run({emailConnection:{findMany:m.connections,update:m.save},managementSyncState:{upsert:m.upsert,updateMany:m.lease,update:m.state}})}}));
import {POST} from "./route";
const start=new Date(Date.now()+3600000).toISOString();
const post=(startsAt:unknown=start)=>POST(new Request("https://hub.test/api/atendimento/gmail/receiving",{method:"POST",body:JSON.stringify({startsAt})}));
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({active:true,role:"MASTER",organizationId:"org",userId:"user"});m.permission.mockResolvedValue({canView:true,canManage:true});m.connections.mockResolvedValue([{id:"box",metadata:{other:"preserve",liveHistoryId:"old"}}]);m.lease.mockResolvedValue({count:1});});
it("saves a durable future start under the same lease used by Gmail ingestion, preserving existing mail",async()=>{
 const response=await post();expect(response.status).toBe(200);expect(m.connections.mock.calls[0][0].where).toEqual({organizationId:"org",provider:"GMAIL",active:true});
 expect(m.save.mock.calls[0][0].data).toMatchObject({externalId:null,historyImportCancelledAt:expect.any(Date),metadata:{receivingStartsAt:start,other:"preserve",liveHistoryId:null,inboxBackfillComplete:true}});
 expect(m.state.mock.calls[0][0].data).toEqual({leaseUntil:null,lastError:null});
});
it("does not reconfigure a currently running importer",async()=>{m.lease.mockResolvedValueOnce({count:0});expect((await post()).status).toBe(409);expect(m.save).not.toHaveBeenCalled();});
it("rejects operator configuration even with legacy manage access",async()=>{m.member.mockResolvedValueOnce({active:true,role:"OPERATOR",organizationId:"org"});expect((await post()).status).toBe(403);expect(m.connections).not.toHaveBeenCalled();});
it.each([null,"invalid","2026-01-01T00:00:00Z","2099-01-01T00:00:00Z"])("rejects invalid or past starts (%s)",async value=>{expect((await post(value)).status).toBe(400);expect(m.save).not.toHaveBeenCalled();});

it("accepts an explicit Brasília offset and stores the identical UTC instant",async()=>{const local=new Date(Date.parse(start)-3*3600000).toISOString().slice(0,19)+"-03:00";const result=await post(local);expect(result.status).toBe(200);expect((await result.json()).startsAt).toBe(new Date(local).toISOString());});
