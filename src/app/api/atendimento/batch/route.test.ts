import { beforeEach, expect, it, vi } from "vitest";
const m=vi.hoisted(()=>({raw:vi.fn(),member:vi.fn(),permission:vi.fn(),transaction:vi.fn(),update:vi.fn(),tickets:vi.fn(),client:vi.fn(),create:vi.fn(),createMany:vi.fn(),markers:vi.fn(),learn:vi.fn(),save:vi.fn(),members:vi.fn(),clients:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:m.transaction}}));
vi.mock("@/modules/atendimento/auth",()=>({getServiceCenterMember:m.member,getServiceCenterPermission:m.permission,SERVICE_CENTER_MANAGER_ROLES:new Set(["MASTER","ADMIN","MANAGER"])}));
vi.mock("@/modules/atendimento/spam",()=>({learnEmailSpam:m.learn}));
import {POST} from "./route";
const row=(id:string,types:string[]=[])=>({id,status:"NEW",clientId:"before",senderEmail:"sender@example.test",senderName:"Sender",history:types.map(type=>({type}))});
const call=(action:string,ids:unknown=["a","b"],clientId?:string)=>POST(new Request("https://hub.test/api/atendimento/batch",{method:"POST",body:JSON.stringify({action,ids,clientId})}));
beforeEach(()=>{
 vi.resetAllMocks();m.member.mockResolvedValue({userId:"operator",organizationId:"org",role:"MASTER"});m.permission.mockResolvedValue({canView:true,canEdit:true,canDelete:true,canManage:true});
 m.transaction.mockImplementation(async run=>run({$executeRaw:m.raw,serviceTicket:{updateMany:m.update,findMany:m.tickets,update:m.save},organizationMember:{findMany:m.members},client:{findFirst:m.client,findMany:m.clients},serviceTicketHistory:{create:m.create,createMany:m.createMany,updateMany:m.markers}}));
 m.members.mockResolvedValue([{userId:"ap"},{userId:"ar"},{userId:"leader"}]);m.update.mockResolvedValue({count:2});m.tickets.mockResolvedValue([row("a"),row("b")]);m.client.mockResolvedValue({id:"destination",serviceSquad:"SQUAD_1",payableResponsibleId:"ap",receivableResponsibleId:"ar",operationLeaderId:"leader",generalResponsibleId:null});m.markers.mockResolvedValue({count:1});m.learn.mockResolvedValue({learned:true,changed:3});
});
it("requires authentication and the appropriate action permission",async()=>{
 m.member.mockResolvedValueOnce(null);expect((await call("archive")).status).toBe(401);
 m.permission.mockResolvedValueOnce({canView:true,canEdit:false,canDelete:false,canManage:true});expect((await call("archive")).status).toBe(403);
 m.permission.mockResolvedValueOnce({canView:true,canEdit:true,canDelete:false,canManage:true});expect((await call("trash")).status).toBe(403);
 expect(m.transaction).not.toHaveBeenCalled();
});
it.each([[],["a","a"],Array.from({length:101},(_,i)=>"id"+i),[""],null])("rejects invalid or duplicate selections %j",async ids=>{
 expect((await call("archive",ids)).status).toBe(400);expect(m.transaction).not.toHaveBeenCalled();
});
it("archives only the exact selected email IDs in the current organization",async()=>{
 expect((await call("archive")).status).toBe(200);
 expect(m.update.mock.calls[0][0]).toEqual({where:{id:{in:["a","b"]},organizationId:"org",source:{in:["GMAIL","MANUAL"]}},data:{updatedAt:expect.any(Date)}});
 expect(m.createMany).toHaveBeenCalledWith({data:[expect.objectContaining({ticketId:"a",type:"MAILBOX_ARCHIVED",userId:"operator"}),expect.objectContaining({ticketId:"b",type:"MAILBOX_ARCHIVED",userId:"operator"})]});
 expect(m.learn).not.toHaveBeenCalled();expect(m.update).toHaveBeenCalledTimes(1);
});
it("allows an operator to act only on their assigned emails, and rejects an incomplete batch",async()=>{
 m.member.mockResolvedValue({userId:"operator",organizationId:"org",role:"OPERATOR"});m.permission.mockResolvedValue({canView:true,canEdit:true,canDelete:true,canManage:false});m.update.mockResolvedValueOnce({count:1});
 expect((await call("archive")).status).toBe(409);expect(m.update.mock.calls[0][0].where.assignedToId).toBe("operator");expect(m.createMany).not.toHaveBeenCalled();expect(m.tickets).not.toHaveBeenCalled();
});
it("is idempotent when the archive marker already exists",async()=>{
 m.tickets.mockResolvedValue([row("a",["MAILBOX_ARCHIVED"]),row("b",["MAILBOX_ARCHIVED"])]);
 expect((await call("archive")).status).toBe(200);expect(m.createMany).not.toHaveBeenCalled();
});
it("excludes soft-deleted mail with a reversible marker, preserving status and messages",async()=>{
 expect((await call("trash")).status).toBe(200);expect(m.createMany.mock.calls[0][0].data.map((x:{type:string})=>x.type)).toEqual(["MAILBOX_TRASHED","MAILBOX_TRASHED"]);expect(m.update).toHaveBeenCalledTimes(1);
});
it("restores a trashed archived email back to the archive, leaving its earlier marker intact",async()=>{
 m.tickets.mockResolvedValue([row("a",["MAILBOX_ARCHIVED"]),row("b",["MAILBOX_ARCHIVED","MAILBOX_TRASHED"])]);
 expect((await call("restore")).status).toBe(200);
 expect(m.markers.mock.calls.map(([x])=>x.where)).toEqual([{ticketId:{in:["b"]},type:"MAILBOX_TRASHED"},{ticketId:{in:["a"]},type:"MAILBOX_ARCHIVED"}]);expect(m.createMany).toHaveBeenCalledTimes(2);
});
it("requires restoring trash before reclassifying it",async()=>{
 m.tickets.mockResolvedValue([row("a",["MAILBOX_TRASHED"]),row("b")]);expect((await call("client",undefined,"destination")).status).toBe(409);expect(m.createMany).not.toHaveBeenCalled();
});
it("links selected mail to the client and derives each financial owner without changing status",async()=>{
 m.tickets.mockResolvedValue([{...row('a'),subject:'Boleto fornecedor',messages:[{textBody:'Fatura para pagamento',htmlBody:null}]},{...row('b'),subject:'Contas a receber',messages:[{textBody:'Recebimento de vendas',htmlBody:null}]}]);
 expect((await call('client',undefined,'destination')).status).toBe(200);
 expect(m.client.mock.calls[0][0].where).toEqual({id:'destination',organizationId:'org',active:true});
 expect(m.update.mock.calls[1][0]).toMatchObject({where:{id:{in:['a']}},data:{clientId:'destination',routingArea:'ACCOUNTS_PAYABLE',assignedToId:'ap'}});
 expect(m.update.mock.calls[2][0]).toMatchObject({where:{id:{in:['b']}},data:{clientId:'destination',routingArea:'ACCOUNTS_RECEIVABLE',assignedToId:'ar'}});
 expect(m.update.mock.calls.every(([q])=>!('status' in q.data))).toBe(true);
 expect(m.createMany.mock.calls[0][0].data[0].type).toBe('CLIENT_CHANGED');
});

it("rejects unavailable destination clients and operator reassignment",async()=>{
 m.client.mockResolvedValueOnce(null);expect((await call("client",undefined,"destination")).status).toBe(400);expect(m.update).not.toHaveBeenCalled();
 m.member.mockResolvedValueOnce({userId:"operator",organizationId:"org",role:"OPERATOR"});m.permission.mockResolvedValueOnce({canView:true,canEdit:true,canManage:false});expect((await call("client",undefined,"destination")).status).toBe(403);
});
it("moves archived mail to Spam and learns a repeated sender only once",async()=>{
 expect((await call("spam")).status).toBe(200);expect(m.markers).toHaveBeenCalledWith(expect.objectContaining({where:{ticketId:{in:["a","b"]},type:"MAILBOX_ARCHIVED"}}));expect(m.update.mock.calls[1][0].data).toEqual({status:"SPAM",isSpam:true,resolvedAt:null});expect(m.learn).toHaveBeenCalledTimes(1);
});
it("reports a rule failure separately after selected messages were committed to Spam",async()=>{
 m.learn.mockRejectedValueOnce(Error("private error"));const response=await call("spam");expect(response.status).toBe(200);expect((await response.json()).warning).toContain("selecionados foram marcados");
});
it("checks each original sender behind a shared forwarding mailbox",async()=>{
 m.tickets.mockResolvedValue(["a","b"].map(id=>({...row(id),senderEmail:"suporte@fortunogestao.com.br",senderName:"Via Operações"})));
 expect((await call("spam")).status).toBe(200);expect(m.learn).toHaveBeenCalledTimes(2);
});
it("returns a safe error if the transaction fails",async()=>{
 m.transaction.mockRejectedValueOnce(Error("private database details"));const response=await call("archive");expect(response.status).toBe(503);expect(JSON.stringify(await response.json())).not.toContain("private database");
});

it("transfere para o setor preservando clientes diferentes, donos e não lido",async()=>{
 m.tickets.mockResolvedValue([{...row("a"),clientId:"c1",routingArea:"GENERAL"},{...row("b"),clientId:"c2",routingArea:"GENERAL"}]);
 m.clients.mockResolvedValue([{id:"c1",serviceSquad:"SQUAD_1",payableResponsibleId:"ap"},{id:"c2",serviceSquad:"SQUAD_2",payableResponsibleId:"ar"}]);
 const response=await POST(new Request("https://hub.test/api/atendimento/batch",{method:"POST",body:JSON.stringify({action:"sector",ids:["a","b"],area:"ACCOUNTS_PAYABLE"})}));
 expect(response.status).toBe(200);expect(m.raw).toHaveBeenCalledTimes(2);
 expect(m.update.mock.calls.slice(1).map(([args])=>args.data)).toEqual([{routingArea:"ACCOUNTS_PAYABLE",routingSquad:"SQUAD_1",assignedToId:"ap",assignedAt:expect.any(Date)},{routingArea:"ACCOUNTS_PAYABLE",routingSquad:"SQUAD_2",assignedToId:"ar",assignedAt:expect.any(Date)}]);
 expect(m.createMany.mock.calls.flatMap(([args])=>args.data).map(row=>row.metadata.clientId)).toEqual(["c1","c2"]);
});
it("não transfere e-mails sem cliente ou tickets concluídos para caixas financeiras",async()=>{
 const request=()=>POST(new Request("https://hub.test/api/atendimento/batch",{method:"POST",body:JSON.stringify({action:"sector",ids:["a","b"],area:"ACCOUNTS_RECEIVABLE"})}));
 m.tickets.mockResolvedValue([{...row("a"),clientId:null},row("b")]);expect((await request()).status).toBe(400);expect(m.raw).not.toHaveBeenCalled();
 m.tickets.mockResolvedValue([{...row("a"),status:"RESOLVED"},row("b")]);expect((await request()).status).toBe(400);expect(m.raw).not.toHaveBeenCalled();
});
