import {describe,it,expect} from "vitest";
import {clearsClientContext,isQueryContinuation,lastHubQuery,normalizeHubQuery,queryMemory} from "./query-context";
const initial={area:"tasks",client_id:"",query:"Quantas tarefas abertas hoje?",period_start:"2026-12-16",period_end:"2026-12-16",status:"PENDING",search_term:"",record_id:"",offset:0,responsible_name:""};
const history=[{role:"USER",content:initial.query},{role:"ASSISTANT",content:"185 tarefas.",metadata:{toolEvents:[{name:"query_hub",arguments:initial,ok:true,queryContext:{area:"tasks",total:185,queriedAt:"2026-12-16T12:00Z",filters:initial,period:{start:"2026-12-16",end:"2026-12-16"}}}]}}];
describe("continuidade dos critérios da conversa",()=>{
 it("e a Eduarda mantém dia e abertas mesmo se o modelo enviar outros filtros",()=>{
  const args=normalizeHubQuery({...initial,status:"COMPLETED",period_start:"",period_end:"",search_term:"Eduarda"},"E a Eduarda?",history);
  expect(args).toMatchObject({status:"PENDING",period_start:"2026-12-16",period_end:"2026-12-16",responsible_name:"eduarda",search_term:"",offset:0});
  expect(args.query).toBe("E a Eduarda?");
 });
 it("uma mudança de status não mantém o filtro anterior por engano",()=>{
  expect(normalizeHubQuery(initial,"E as concluídas?",history)).toMatchObject({status:"COMPLETED",period_start:"2026-12-16"});
  expect(normalizeHubQuery(initial,"E as de ontem?",history,new Date("2026-12-16T15:00Z"))).toMatchObject({period_start:"2026-12-15",period_end:"2026-12-15"});
 });
 it("atrasadas em geral não ficam presas ao único dia da consulta de hoje",()=>{
  expect(normalizeHubQuery(initial,"E quantas estão atrasadas?",history)).toMatchObject({status:"PENDING",period_start:"",period_end:""});
  expect(normalizeHubQuery(initial,"E dessas quantas estão atrasadas?",history)).toMatchObject({period_start:"2026-12-16"});
 });
 it("corrige o status contraditório em uma consulta inicial",()=>{
  expect(normalizeHubQuery({...initial,status:"COMPLETED"},"Quantas tarefas abertas hoje?",[],new Date("2026-12-16T15:00Z"))).toMatchObject({status:"PENDING",period_start:"2026-12-16"});
 });
 it("retém a última consulta após interação social sem transformar saudações em consultas",()=>{
  const mixed=[...history,{role:"USER",content:"obrigado"},{role:"ASSISTANT",content:"Disponha!",metadata:{}}];
  expect(isQueryContinuation("E a Eduarda?",mixed)).toBe(true);
  expect(isQueryContinuation("Obrigado!",mixed)).toBe(false);
  expect(isQueryContinuation("E quantos e-mails chegaram?",mixed)).toBe(false);
 });
 it("mudar para todas as pessoas não mantém o nome da anterior",()=>{
  const named=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{...initial,responsible_name:"Eduarda Rocha"}}]}}];
  expect(normalizeHubQuery(initial,"E todos os colaboradores?",named)).toMatchObject({responsible_name:""});
 });
 it("não usa consultas fracassadas nem persiste linhas e campos arbitrários na memória",()=>{
  const memory=queryMemory({area:"tasks",total:185,items:[{secret:"NÃO_ENVIAR"}],filters:{...initial,privateField:"NÃO_ENVIAR"},metadata:{secret:"NÃO_ENVIAR"}});
  expect(JSON.stringify(memory)).not.toContain("NÃO_ENVIAR");
  expect(lastHubQuery([{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",arguments:initial,ok:false}]}}])).toBeNull();
  expect(JSON.stringify(lastHubQuery([{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",arguments:{...initial,secret:"NÃO_ENVIAR"},ok:true}]}}]))).not.toContain("NÃO_ENVIAR");
 });
});

it("nova pessoa em pergunta completa substitui a anterior e preserva o período",()=>{
 const history=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{...initial,responsible_name:"Eduarda Rocha"}}]}}];
 expect(normalizeHubQuery({...initial,responsible_name:"Brunna Ferreira"},"E quantas a Brunna tem?",history)).toMatchObject({responsible_name:"Brunna Ferreira",period_start:"2026-12-16"});
});
it("referência curta exige leitura e paginação não volta à primeira página",()=>{
 const history=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:initial}]}}];
 expect(isQueryContinuation("Quais são?",history)).toBe(true);
 expect(normalizeHubQuery({...initial,offset:20},"Continue na próxima página",history)).toMatchObject({offset:20});
});

it("não concluídas e sem impedimento não são interpretadas como concluídas/impedidas",()=>{
 expect(normalizeHubQuery(initial,"Quantas tarefas não concluídas hoje?",[])).toMatchObject({status:"PENDING"});
 expect(normalizeHubQuery(initial,"E sem impedimento?",[])).toMatchObject({status:"PENDING_UNBLOCKED"});
});
it("comparação mantém as subconsultas distintas em vez de forçar o mesmo status",()=>{
 const question="Compare as atividades abertas e concluídas hoje";
 expect(normalizeHubQuery({...initial,status:"COMPLETED",query:"Tarefas concluídas hoje"},question,[])).toMatchObject({status:"COMPLETED",query:"Tarefas concluídas hoje"});
 expect(normalizeHubQuery({...initial,status:"PENDING",query:"Tarefas abertas hoje"},question,[])).toMatchObject({status:"PENDING",query:"Tarefas abertas hoje"});
});

it("minhas tarefas não vira a carteira geral ao pedir a lista",()=>{
 const history=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{...initial,query:"Minhas tarefas abertas hoje"}}]}}];
 expect(normalizeHubQuery(initial,"E quais são?",history).query).toContain("minhas atividades");
 expect(normalizeHubQuery(initial,"E todos os colaboradores?",history).query).not.toContain("minhas atividades");
});
it("pedidos de redação e conversa não obrigam consulta de dados sem necessidade",()=>{
 const history=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:initial}]}}];
 expect(isQueryContinuation("Agora escreva uma mensagem simpática",history)).toBe(false);
});

it("mudar de fonte para Conta Azul não reaplica filtros antigos de tarefas",()=>{
 const changed=[...history,{role:"ASSISTANT",metadata:{toolEvents:[{name:"get_client_financial_position",ok:true,arguments:{client_id:"c1",metric:"OPEN_PAYABLES"}}]}}];
 expect(lastHubQuery(changed)).toBeNull();
 expect(isQueryContinuation("E a receber?",changed)).toBe(false);
});
it("uma pergunta causal não vira o nome de um colaborador",()=>{
 expect(normalizeHubQuery(initial,"E por que?",history).responsible_name).toBe("");
 expect(isQueryContinuation("E agora?",history)).toBe(false);
});
it("e da pessoa em e-mails mantém o período e o status de ticket, sem convertê-lo em tarefa",()=>{
 const email={...initial,area:"email",status:"NEW",responsible_name:"Brunna Ferreira"};
 const prior=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:email}]}}];
 expect(normalizeHubQuery({...email,responsible_name:"",period_start:"",period_end:""},"E da Eduarda?",prior)).toMatchObject({area:"email",responsible_name:"eduarda",status:"NEW",period_start:"2026-12-16"});
});

it("cliente identificado na frase não vira filtro de colaborador",()=>{
 const prior=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{...initial,client_id:"old"}}]}}];
 const args=normalizeHubQuery({...initial,client_id:"lazu"},"E da Lazu?",prior,new Date("2026-12-16T15:00Z"),{id:"lazu"});
 expect(args).toMatchObject({client_id:"lazu",responsible_name:""});
});
it("pedir todos os clientes limpa o filtro anterior e mantém os outros critérios",()=>{
 const prior=[{role:"ASSISTANT",metadata:{toolEvents:[{name:"query_hub",ok:true,arguments:{...initial,client_id:"old",responsible_name:"Eduarda Rocha"}}]}}];
 expect(normalizeHubQuery(initial,"Agora todos os clientes",prior)).toMatchObject({client_id:"",responsible_name:"Eduarda Rocha",period_start:"2026-12-16"});
});

it("visão geral de uma empresa é diferente de remover o cliente",()=>{
 expect(clearsClientContext("Agora visão geral")).toBe(true);
 expect(clearsClientContext("Quero uma visão geral do cliente Lazu")).toBe(false);
});
