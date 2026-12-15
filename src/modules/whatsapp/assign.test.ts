vi.mock("server-only",()=>({}));
import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permission:vi.fn(),change:vi.fn(),history:vi.fn(),message:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{organizationMember:{findFirst:m.member},$transaction:m.transaction}}));
vi.mock("@/modules/atendimento/auth",()=>({getWhatsAppPermission:m.permission}));
import {assignWhatsAppTicket} from "./assign";
const current={id:"ticket",organizationId:"org",assignedToId:null,status:"NEW",recipientEmail:"wa-account:instance:5500"},actor={organizationId:"org",userId:"ana",user:{name:"Ana",email:"ana@example.test"}};
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({role:"OPERATOR",user:{name:"Ana",email:"ana@example.test"}});m.permission.mockResolvedValue({canView:true,canEdit:true});m.change.mockResolvedValue({count:1});m.transaction.mockImplementation(async cb=>cb({serviceTicket:{updateMany:m.change},serviceTicketHistory:{create:m.history},serviceMessage:{create:m.message}}));});
it("assume por comparação atômica e registra só evento interno com nome",async()=>{
 await assignWhatsAppTicket(current,actor,false);
 expect(m.change.mock.calls[0][0].where).toMatchObject({id:"ticket",organizationId:"org",assignedToId:null,recipientEmail:current.recipientEmail});
 expect(m.message.mock.calls[0][0].data).toMatchObject({direction:"INTERNAL",textBody:"Ana assumiu este chamado.",toEmails:[],providerMetadata:{type:"WHATSAPP_ASSIGNED"}});
});
it("duas tentativas concorrentes não sobrescrevem outro responsável nem duplicam o evento",async()=>{
 m.change.mockResolvedValue({count:0});await expect(assignWhatsAppTicket(current,actor,false)).rejects.toMatchObject({status:409});expect(m.history).not.toHaveBeenCalled();expect(m.message).not.toHaveBeenCalled();
});
it("repetir a própria assunção é idempotente; colaborador inativo ou sem permissão não assume",async()=>{
 await assignWhatsAppTicket({...current,assignedToId:"ana"},actor,false);expect(m.transaction).not.toHaveBeenCalled();
 m.member.mockResolvedValue(null);await expect(assignWhatsAppTicket(current,actor,false)).rejects.toMatchObject({status:400});
 m.member.mockResolvedValue({role:"OPERATOR",user:actor.user});m.permission.mockResolvedValue({canView:false,canEdit:false});await expect(assignWhatsAppTicket(current,actor,false)).rejects.toMatchObject({status:400});
});
it("nega organização alheia e assunção de chamado ocupado por operador sem gestão",async()=>{
 await expect(assignWhatsAppTicket({...current,organizationId:"other"},actor,false)).rejects.toMatchObject({status:404});
 await expect(assignWhatsAppTicket({...current,assignedToId:"other"},actor,false)).rejects.toMatchObject({status:403});expect(m.change).not.toHaveBeenCalled();
});
