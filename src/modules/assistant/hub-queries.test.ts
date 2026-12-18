import {overdueActivityDates} from "@/modules/operations/activity-deadline";
import {beforeEach,describe,it,expect,vi} from "vitest";
const mock=vi.hoisted(()=>({permissions:vi.fn(),allowed:vi.fn(),members:vi.fn(),find:vi.fn(),group:vi.fn(),count:vi.fn(),account:vi.fn(),reviews:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{
 organizationMember:{findMany:mock.members},operationActivity:{findMany:mock.find,groupBy:mock.group},
 serviceTicket:{findMany:mock.find,groupBy:mock.group},teamMeeting:{findMany:mock.find,count:mock.count},client:{findMany:mock.find,count:mock.count},purchaseInvoice:{findMany:mock.find,count:mock.count},importJob:{findMany:mock.find,count:mock.count},documentImportReview:{findMany:mock.reviews,count:mock.count},exchangeRate:{findMany:mock.find},emailConnection:{findMany:mock.find},contaAzulConnection:{findMany:mock.find},whatsAppConnection:{findMany:mock.find},
 operationTimeEntry:{groupBy:mock.group},notice:{findMany:mock.find,count:mock.count},
}}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:mock.permissions}));
vi.mock("./auth",()=>({findAssistantClient:mock.allowed,hasOrganizationClientScope:(m:{role:string})=>["MASTER","ADMIN","MANAGER"].includes(m.role),assistantClientAccessWhere:()=>({payableResponsibleId:"u1"})}));
vi.mock("@/modules/whatsapp/account-scope",()=>({currentWhatsAppAccount:mock.account,accountMessageWhere:()=>({externalMessageId:{startsWith:"uazapi:123:"}})}));
import {queryHub} from "./hub-queries";
import type {AssistantMember} from "./auth";
const member={id:"m1",userId:"u1",organizationId:"o1",role:"OPERATOR",isTeamLeader:false,teamMemberUserIds:[],user:{id:"u1",name:"Exemplo",email:"example@example.com"}} as AssistantMember;
beforeEach(()=>{vi.resetAllMocks();mock.permissions.mockResolvedValue(new Proxy({},{get:()=>({canView:true})}));mock.allowed.mockResolvedValue({id:"c1"});mock.members.mockResolvedValue([]);mock.find.mockResolvedValue([]);mock.group.mockResolvedValue([]);mock.count.mockResolvedValue(0);mock.reviews.mockResolvedValue([]);mock.account.mockResolvedValue({where:{organizationId:"o1",source:"WHATSAPP_API",recipientEmail:"wa-account:a:123"},connection:{phone:"123"}});});
describe("consultas reais com escopo e limites",()=>{
 it("não consulta dados quando a área foi bloqueada",async()=>{
  mock.permissions.mockResolvedValue({OPERATIONS:{canView:false}});
  await expect(queryHub(member,{area:"tasks",clientId:"c1"})).rejects.toThrow("perfil");expect(mock.find).not.toHaveBeenCalled();
 });
 it("não consulta cliente de outra carteira",async()=>{
  mock.allowed.mockResolvedValue(null);await expect(queryHub(member,{area:"tasks",clientId:"foreign"})).rejects.toThrow("fora");
  expect(mock.find).not.toHaveBeenCalled();
 });
 it("aplica organização, responsável, impedimento e período sem sumir com o motivo",async()=>{
  mock.find.mockResolvedValue([{title:"Teste",blockedReason:"Aguardando guia"}]);mock.group.mockResolvedValue([{status:"BLOCKED",_count:45}]);
  const result=await queryHub(member,{area:"tasks",clientId:"c1",query:"Tarefas impedidas hoje",start:"2026-12-14",end:"2026-12-14"});
  expect(mock.find.mock.calls[0][0]).toMatchObject({take:20,where:{organizationId:"o1",clientId:"c1",responsibleId:{in:["u1"]},status:"BLOCKED",deletedAt:null},select:{blockedReason:true}});
  expect(result).toMatchObject({total:45,limited:true,items:[{blockedReason:"Aguardando guia"}]});
 });
 it("usa a conta WhatsApp atual e não retorna notas internas",async()=>{
  await queryHub(member,{area:"whatsapp",clientId:"c1",query:"Chamados abertos"});
  const query=mock.find.mock.calls[0][0];
  expect(query.where).toMatchObject({organizationId:"o1",source:"WHATSAPP_API",recipientEmail:"wa-account:a:123"});
  expect(query.select.messages.where).toMatchObject({direction:{in:["INBOUND","OUTBOUND"]},externalMessageId:{startsWith:"uazapi:123:"}});
 });
 it("conexões não expõem tokens e exigem administração além da permissão",async()=>{
  await expect(queryHub(member,{area:"connections"})).rejects.toThrow("administração");expect(mock.find).not.toHaveBeenCalled();
  await queryHub({...member,role:"MASTER"},{area:"connections"});
  expect(JSON.stringify(mock.find.mock.calls)).not.toMatch(/encrypted|tokenEncrypted|metadata/);
 });
 it("recusa área arbitrária e datas inválidas antes da consulta",async()=>{
  await expect(queryHub(member,{area:"SQL" as "tasks"})).rejects.toThrow("Área");
  await expect(queryHub(member,{area:"tasks",start:"bad",end:"bad"})).rejects.toThrow("Período");
  expect(mock.find).not.toHaveBeenCalled();
 });
});

it("pesquisa o conteúdo antigo no servidor e retorna a mensagem correspondente",async()=>{
 await queryHub(member,{area:"email",clientId:"c1",searchTerm:"Guia outubro",recordId:"ticket1",query:"Busque a guia"});
 const args=mock.find.mock.calls[0][0];
 expect(args.where.AND).toEqual(expect.arrayContaining([expect.objectContaining({OR:expect.arrayContaining([{subject:{contains:"Guia outubro",mode:"insensitive"}}])})]));
 expect(args.select.messages.where).toMatchObject({textBody:{contains:"Guia outubro",mode:"insensitive"},direction:{in:["INBOUND","OUTBOUND"]}});
 expect(args.where.id).toBe("ticket1");expect(args.select.messages.take).toBe(20);
});
it("consulta a programação por data civil, sem excluir as tarefas de meia-noite UTC",async()=>{
 await queryHub(member,{area:"tasks",start:"2026-12-15",end:"2026-12-15",offset:20});
 expect(mock.find.mock.calls[0][0]).toMatchObject({skip:20,take:20,where:{scheduledDate:{gte:new Date("2026-12-15T00:00Z"),lte:new Date("2026-12-15T23:59:59.999Z")}}});
});
it("continua a lista com o total do recorte e preserva o escopo pessoal",async()=>{
 mock.find.mockResolvedValue(Array.from({length:20},(_,id)=>({id})));mock.group.mockResolvedValue([{status:"OPEN",_count:45}]);
 const result=await queryHub(member,{area:"tasks",query:"Minhas tarefas abertas",offset:20});
 expect(result).toMatchObject({offset:20,pageSize:20,total:45,nextOffset:40,limited:true});
 expect(mock.find.mock.calls[0][0].where.responsibleId).toEqual({in:["u1"]});
});
it("central de reuniões consulta participantes, atas e encaminhamentos, sem ler a agenda pessoal",async()=>{
 await queryHub(member,{area:"meetings",recordId:"meeting1",searchTerm:"Alinhamento"});
 expect(mock.permissions).toHaveBeenCalledWith("o1","OPERATOR");
 expect(mock.find.mock.calls[0][0]).toMatchObject({where:{organizationId:"o1",deletedAt:null,id:"meeting1",AND:[{OR:[{createdById:"u1"},{participants:{some:{userId:"u1"}}}]}]},select:{notes:true,report:{select:{content:true}},actions:expect.any(Object)}});
});
it.each(["clients","meetings","purchase","investments","contracts","exchange","sales","management","dashboard"] as const)("bloqueia a nova área %s sem leitura quando não há permissão",async area=>{
 mock.permissions.mockResolvedValue(new Proxy({},{get:()=>({canView:false})}));
 await expect(queryHub(member,{area})).rejects.toThrow("perfil");expect(mock.find).not.toHaveBeenCalled();expect(mock.reviews).not.toHaveBeenCalled();
});
it("notas de compra têm fonte, total e permissão próprios",async()=>{
 mock.count.mockResolvedValue(7);const result=await queryHub(member,{area:"purchase",clientId:"c1",status:"FAILED"});
 expect(result.total).toBe(7);expect(mock.find.mock.calls[0][0]).toMatchObject({where:{organizationId:"o1",clientId:"c1",createdById:{in:["u1"]},status:"FAILED"},select:{totalInvoice:true,supplierName:true}});
 expect(JSON.stringify(mock.find.mock.calls)).not.toMatch(/rawXml|metadata/);
});
it.each([["investments","INVESTMENT"],["contracts","CONTRACT"]] as const)("revisões de %s não expõem arquivos brutos ou payloads financeiros",async(area,kind)=>{
 mock.find.mockResolvedValue([{id:"c1",name:"Cliente"}]);await queryHub(member,{area,clientId:"c1"});
 expect(mock.reviews.mock.calls[0][0]).toMatchObject({where:{organizationId:"o1",clientId:{in:["c1"]},kind,userId:{in:["u1"]}}});
 expect(JSON.stringify(mock.reviews.mock.calls)).not.toMatch(/"data"|"payload"|simulation|fingerprint/);
});
it("valida paginação e situações em vez de ignorá-las",async()=>{
 await expect(queryHub(member,{area:"tasks",offset:-1})).rejects.toThrow("Página");
 await expect(queryHub(member,{area:"tasks",status:"SQL"})).rejects.toThrow("inválida");
});

it("detalha somente campos financeiros necessários da revisão, sem CPF, contatos ou evidência bruta",async()=>{
 mock.find.mockResolvedValue([{id:"c1",name:"Cliente"}]);
 mock.reviews.mockResolvedValue([{id:"r1",clientId:"c1",kind:"CONTRACT",data:{description:"Serviço",amountCents:125000,buyerEmail:"private@example.invalid",buyerDocument:"DADO_PRIVADO",evidence:"CONTEUDO_BRUTO"}}]);
 const result=await queryHub(member,{area:"contracts",clientId:"c1",recordId:"r1"});
 expect(result.items[0]).toMatchObject({details:{description:"Serviço",amountCents:125000}});
 expect(JSON.stringify(result)).not.toMatch(/private@example|DADO_PRIVADO|CONTEUDO_BRUTO/);
});

it("aplica abertas como conjunto e devolve filtros reais para manter a conversa",async()=>{
 mock.members.mockResolvedValue([{userId:"ed",user:{name:"Eduarda Rocha"}}]);
 mock.group.mockResolvedValue([{status:"OPEN",_count:11},{status:"BLOCKED",_count:2}]);
 const result=await queryHub({...member,role:"MASTER"},{area:"tasks",query:"E a Eduarda?",responsibleName:"Eduarda",status:"PENDING",start:"2026-12-16",end:"2026-12-16"});
 expect(mock.find.mock.calls[0][0].where).toMatchObject({responsibleId:{in:["ed"]},status:{in:["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]}});
 expect(result).toMatchObject({total:13,filters:{responsible_name:"Eduarda Rocha",status:"PENDING",period_start:"2026-12-16"}});
});
it("não transforma nome desconhecido em consulta de toda a equipe",async()=>{
 await expect(queryHub(member,{area:"tasks",responsibleName:"Pessoa fora do acesso"})).rejects.toThrow("Colaborador não encontrado");
 expect(mock.find).not.toHaveBeenCalled();
});
it("confirma homônimos e não escolhe arbitrariamente um responsável",async()=>{
 mock.members.mockResolvedValue([{userId:"ed1",user:{name:"Eduarda Rocha"}},{userId:"ed2",user:{name:"Eduarda Silva"}}]);
 await expect(queryHub(member,{area:"tasks",responsibleName:"Eduarda"})).rejects.toThrow("mais de um");
});
it("rejeita status de concluídas em uma pergunta de abertas, sem devolver um total falso",async()=>{
 await expect(queryHub(member,{area:"tasks",query:"Tarefas abertas hoje",status:"COMPLETED"})).rejects.toThrow("contradiz");
 expect(mock.find).not.toHaveBeenCalled();
});

it("não concluídas continua sendo pendentes e não inverte o sentido da pergunta",async()=>{
 await queryHub(member,{area:"tasks",query:"Tarefas não concluídas hoje",status:"PENDING"});
 expect(mock.find.mock.calls[0][0].where.status).toEqual({in:["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]});
});

it("usa o mesmo critério de atraso da gestão: data programada, ou vencimento quando não há programação",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-16T15:00Z"));
 try{
  await queryHub({...member,role:"MASTER"},{area:"tasks",query:"Quantas tarefas vencidas?"});
  const where=mock.find.mock.calls[0][0].where;
  expect(where.AND).toEqual([overdueActivityDates()]);
  expect(where.status).toEqual({in:["OPEN","IN_PROGRESS","PAUSED","BLOCKED"]});
  expect(where.dueAt).toBeUndefined();
 }finally{vi.useRealTimers();}
});
it("reconhece a pessoa na frase natural sem filtrar o título pelo nome",async()=>{
 mock.members.mockResolvedValue([{userId:"ed",user:{name:"Eduarda Rocha"}}]);
 const result=await queryHub({...member,role:"MASTER"},{area:"tasks",query:"Quantas atividades a Eduarda tem hoje?"});
 expect(mock.find.mock.calls[0][0].where.responsibleId).toEqual({in:["ed"]});
 expect(result.filters.responsible_name).toBe("Eduarda Rocha");
});
it.each(["email","whatsapp"] as const)("aplica colaborador em %s sem mudar de carteira nem incluir outros responsáveis",async area=>{
 mock.members.mockResolvedValue([{userId:"ed",user:{name:"Eduarda Rocha"}}]);
 await queryHub({...member,role:"MASTER"},{area,responsibleName:"Eduarda",query:"Quantos atendimentos da Eduarda?"});
 expect(mock.find.mock.calls[0][0].where).toMatchObject({assignedToId:{in:["ed"]}});
});

it("busca textual e atraso se combinam, sem apagar o título procurado",async()=>{
 await queryHub({...member,role:"MASTER"},{area:"tasks",query:"Tarefas atrasadas de conciliação",searchTerm:"conciliação"});
 const where=mock.find.mock.calls[0][0].where;
 expect(where.OR[0]).toEqual({title:{contains:"conciliação",mode:"insensitive"}});
 expect(where.AND).toEqual([overdueActivityDates()]);
});
it("atrasadas hoje significa a pendência anterior existente hoje, sem zerar por filtrar só programação de hoje",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-16T15:00Z"));
 try{
  const result=await queryHub({...member,role:"MASTER"},{area:"tasks",query:"Quantas tarefas estão atrasadas hoje?",start:"2026-12-16",end:"2026-12-16"});
  const where=mock.find.mock.calls[0][0].where;
  expect(where.scheduledDate).toBeUndefined();
  expect(where.AND).toEqual([overdueActivityDates()]);
  expect(result.period).toBeNull();
  expect(result.filters.period_start).toBe("");
 }finally{vi.useRealTimers();}
});

it("consulta Não identificados pelo cliente nulo, sem confundir com responsável ou busca textual",async()=>{
 const result=await queryHub(member,{area:"email",query:"Quantos e-mails não identificados temos?",unidentified:true});
 const where=mock.find.mock.calls[0][0].where;
 expect(where).toMatchObject({organizationId:"o1",clientId:null});
 expect(JSON.stringify(where)).not.toContain('"client":');expect(where.assignedToId).toBeUndefined();
 expect(mock.group.mock.calls[0][0].where).toEqual(where);expect(result.filters.unidentified).toBe(true);
});
it("usa as mesmas pastas e caixas financeiras da central e rejeita filtros inexistentes",async()=>{
 await queryHub({...member,role:"MASTER"},{area:"email",emailView:"RESOLVED"});expect(mock.find.mock.calls[0][0].where.status).toBe("RESOLVED");
 await expect(queryHub(member,{area:"email",emailView:"INVENTED"})).rejects.toThrow("Pasta");
 await expect(queryHub(member,{area:"email",clientId:"c1",unidentified:true})).rejects.toThrow("retire");
});
