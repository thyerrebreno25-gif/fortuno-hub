vi.mock("@/modules/atendimento/read-state",()=>({emailReadStates:m.read}));
import { beforeEach, expect, it, vi } from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),find:vi.fn(),count:vi.fn(),group:vi.fn(),read:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{serviceTicket:{findMany:m.find,count:m.count,groupBy:m.group}}}));
vi.mock("@/modules/atendimento/auth",()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission,SERVICE_CENTER_MANAGER_ROLES:new Set(['MASTER','ADMIN','MANAGER'])}));
import { GET } from "./route";
beforeEach(()=>{vi.clearAllMocks();m.read.mockResolvedValue(new Map());m.member.mockResolvedValue({organizationId:'org',userId:'user',role:'MASTER'});m.permission.mockResolvedValue({canView:true,canManage:true});m.find.mockResolvedValue([]);m.count.mockResolvedValue(0);m.group.mockResolvedValue([]);});
it.each(['GENERAL','MINE','UNASSIGNED','WAITING','RESOLVED','SPAM','ARCHIVED','TRASH'])('keeps the %s email view and every counter scoped to email channels',async view=>{expect((await GET(new Request('https://hub.test/api/atendimento?view='+view+'&search=cliente'))).status).toBe(200);for(const mock of [m.find,m.count,m.group])for(const [query] of mock.mock.calls)expect(query.where).toMatchObject({organizationId:'org',source:{in:['GMAIL','MANUAL']}});});
it('keeps collaborator mailboxes scoped to emails too',async()=>{await GET(new Request('https://hub.test/api/atendimento?assignedToId=operator'));expect(m.find.mock.calls[0][0].where).toMatchObject({assignedToId:'operator',source:{in:['GMAIL','MANUAL']}});});
it('checks permissions before loading emails',async()=>{m.permission.mockResolvedValue({canView:false});expect((await GET(new Request('https://hub.test/api/atendimento'))).status).toBe(403);expect(m.find).not.toHaveBeenCalled();});

it('allows operators their own mailbox and general view but not the management queue or other personal mailboxes',async()=>{m.member.mockResolvedValue({organizationId:'org',userId:'user',role:'OPERATOR'});m.permission.mockResolvedValue({canView:true,canManage:false});expect((await GET(new Request('https://hub.test/api/atendimento?view=GENERAL'))).status).toBe(200);expect(m.find.mock.calls[0][0].where.assignedToId).toBeUndefined();expect((await GET(new Request('https://hub.test/api/atendimento?view=MINE&assignedToId=user'))).status).toBe(200);expect((await GET(new Request('https://hub.test/api/atendimento?view=UNASSIGNED'))).status).toBe(403);expect((await GET(new Request('https://hub.test/api/atendimento?assignedToId=other'))).status).toBe(403);});
it('combines client and status filters and paginates without dropping the selected operator',async()=>{await GET(new Request('https://hub.test/api/atendimento?view=RESOLVED&assignedToId=operator&clientId=client&page=2'));expect(m.find.mock.calls[0][0]).toMatchObject({skip:100,take:100,where:{clientId:'client',assignedToId:'operator',status:'RESOLVED'}});});

it("returns per-user read state and makes new replies unread",async()=>{m.find.mockResolvedValue([{id:"ticket",subject:"Email",messages:[{id:"m2",createdAt:new Date("2026-12-04T13:00:00Z")}]}]);m.read.mockResolvedValue(new Map([["ticket",{id:"m1",createdAt:new Date("2026-12-04T12:00:00Z")}]]));let res=await GET(new Request("https://hub.test/api/atendimento"));expect((await res.json()).tickets[0].isUnread).toBe(true);expect(m.read).toHaveBeenCalledWith("org","user",["ticket"]);m.read.mockResolvedValue(new Map([["ticket",{id:"m2",createdAt:new Date("2026-12-04T13:00:00Z")}]]));res=await GET(new Request("https://hub.test/api/atendimento"));expect((await res.json()).tickets[0].isUnread).toBe(false);});

it('returns financial box counts from ticket groups and filters the selected client area',async()=>{m.group.mockImplementation(async query=>query.by.includes('routingArea')?[{clientId:'client',routingArea:'ACCOUNTS_PAYABLE',_count:{_all:2}},{clientId:'client',routingArea:'GENERAL',_count:{_all:3}},{clientId:'client',routingArea:'UNKNOWN',_count:{_all:1}}]:[]);const response=await GET(new Request('https://hub.test/api/atendimento?clientId=client&box=SUPERVISION&search=invoice'));expect(await response.json()).toMatchObject({clientCounts:{client:6},boxCounts:{client:{ACCOUNTS_PAYABLE:2,SUPERVISION:4}}});expect(m.find.mock.calls[0][0].where).toMatchObject({clientId:'client',AND:[{routingArea:{in:['GENERAL','UNKNOWN']}}]});expect(m.find.mock.calls[0][0].where.OR).toHaveLength(4);});
it('rejects unknown financial boxes before querying tickets',async()=>{expect((await GET(new Request('https://hub.test/api/atendimento?box=wrong'))).status).toBe(400);expect(m.find).not.toHaveBeenCalled();});

it.each(['ACCOUNTS_RECEIVABLE','ACCOUNTS_PAYABLE'])('keeps resolved %s tickets in client totals but outside its work queue and counter',async box=>{
 m.group.mockImplementation(async query=>query.by.includes('routingArea')?[
 {clientId:'client',routingArea:box,status:'NEW',_count:{_all:2}},
 {clientId:'client',routingArea:box,status:'RESOLVED',_count:{_all:3}},
 {clientId:'client',routingArea:'GENERAL',status:'RESOLVED',_count:{_all:1}}]:[]);
 const response=await GET(new Request('https://hub.test/api/atendimento?clientId=client&box='+box+'&portfolio=MINE'));
 expect(await response.json()).toMatchObject({clientCounts:{client:6},boxCounts:{client:{[box]:2,SUPERVISION:1}}});
 expect(m.find.mock.calls[0][0].where.AND).toContainEqual({routingArea:box,status:{not:'RESOLVED'}});
 const grouping=m.group.mock.calls.find(([query])=>query.by.includes('routingArea'))?.[0];
 expect(grouping.by).toContain('status');
 for(const [query] of m.count.mock.calls.slice(0,-1)){
  // The list total intentionally retains its queue predicate; top-level counters do not.
  if(query.where===m.find.mock.calls[0][0].where)continue;
  expect(query.where.clientId).toBeUndefined();
  expect(query.where.AND).not.toContainEqual(expect.objectContaining({routingArea:box}));
 }
});
