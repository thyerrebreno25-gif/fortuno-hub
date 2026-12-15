import {CLIENT_GROUPS} from "@/modules/clients/groups";
import {describe,it,expect} from "vitest";
import {analyticsPeriod} from "@/modules/operations/analytics";
import {buildClientDemand,clientDemandCSV,type DemandEntry,type DemandTicket} from "./client-demand-model";
const period=analyticsPeriod("2026-12-15","2026-12-15"),now=new Date("2026-12-15T18:00Z"),clients=[{id:"a",name:"Cliente A",active:true,team:"Equipe"},{id:"b",name:"Cliente B",active:true,team:null}];
const entry=(v:Partial<DemandEntry>={}):DemandEntry=>({id:"e",clientId:"a",userId:"u",userName:"Ana",startedAt:"2026-12-15T12:00Z",endedAt:"2026-12-15T12:20Z",seconds:1200,kind:"ROUTINE",...v});
const ticket=(v:Partial<DemandTicket>={}):DemandTicket=>({id:"t",clientId:"a",source:"WHATSAPP_API",status:"IN_PROGRESS",isSpam:false,receivedAt:"2026-12-15T12:00Z",resolvedAt:null,assignedToId:"u",assignee:"Ana",routingArea:"GENERAL",emailCount:0,resolutions:[],...v});
const build=(v:Partial<Parameters<typeof buildClientDemand>[0]>={})=>buildClientDemand({clients,entries:[],sessions:[],tickets:[],activities:[],extras:[],...v},period,now);
describe("esforço por cliente",()=>{
 it("inclui toda a carteira, sem transformar falta de registros em tarefas concluídas",()=>{const d=build();expect(d.clients).toHaveLength(2);expect(d.summary).toMatchObject({totalSeconds:0,completed:0});expect(d.clients.every(c=>c.share===0)).toBe(true);});
 it("consolida rotinas, avulsas e onboarding sem inflar programadas/concluídas",()=>{
  const d=build({entries:[entry(),entry({id:"av",kind:"AD_HOC",seconds:600}),entry({id:"on",kind:"ONBOARDING",seconds:300})],activities:[{id:"act",clientId:"a",responsibleId:"u",status:"COMPLETED"}]});
  expect(d.clients[0]).toMatchObject({taskSeconds:2100,routineSeconds:1200,adHocSeconds:600,onboardingSeconds:300,planned:1,completed:1,totalSeconds:2100});
 });
 it("desconta sobreposição do mesmo colaborador/cliente do tempo ativo de atendimento",()=>{
  const d=build({entries:[entry()],sessions:[{clientId:"a",userId:"u",userName:"Ana",pageKey:"whatsapp",startedAt:"2026-12-15T12:10Z",lastSeenAt:"2026-12-15T12:30Z",activeSeconds:1200}]});
  expect(d.clients[0]).toMatchObject({taskSeconds:1200,activeServiceSeconds:1200,overlapSeconds:600,serviceSeconds:600,totalSeconds:1800});
 });
 it("não elimina esforço paralelo de outro colaborador",()=>{
  const d=build({entries:[entry()],sessions:[{clientId:"a",userId:"v",userName:"Bia",pageKey:"email",startedAt:"2026-12-15T12:10Z",lastSeenAt:"2026-12-15T12:20Z",activeSeconds:600}]});
  expect(d.summary.totalSeconds).toBe(1800);expect(d.operators).toHaveLength(2);
 });
 it("conta recebidos/resolvidos no período e pendências atuais de datas anteriores separadamente",()=>{
  const d=build({tickets:[ticket({receivedAt:"2026-12-01T12:00Z",resolvedAt:"2026-12-15T13:00Z",status:"RESOLVED"}),ticket({id:"older",receivedAt:"2026-11-01T12:00Z"}),ticket({id:"spam",isSpam:true}),ticket({id:"sim",source:"WHATSAPP_SIMULATOR"})]});
  expect(d.summary).toMatchObject({whatsappReceived:0,whatsappResolved:1,whatsappOpen:1,totalSeconds:0});
 });
 it("diferencia mensagens recebidas de tickets financeiros e desconsidera arquivados na fila atual",()=>{
  const d=build({tickets:[ticket({id:"mail",source:"GMAIL",routingArea:"ACCOUNTS_PAYABLE",emailCount:3}),ticket({id:"supervision",source:"GMAIL",emailCount:2}),ticket({id:"archived",source:"GMAIL",routingArea:"ACCOUNTS_RECEIVABLE",archived:true})]});
  expect(d.summary).toMatchObject({emailReceived:5,emailTicketsReceived:2,emailTicketsOpen:1});
 });
 it("conta uma resolução por ticket mesmo com eventos repetidos e atribui ao autor da resolução",()=>{
  const d=build({tickets:[ticket({status:"RESOLVED",resolvedAt:null,resolutions:[{at:"2026-12-15T13:00Z",userId:"v"},{at:"2026-12-15T14:00Z",userId:"v"}]})],people:[{id:"v",name:"Bia"}]});
  expect(d.summary.whatsappResolved).toBe(1);expect(d.operators.find(p=>p.id==="v")).toMatchObject({name:"Bia",whatsappResolved:1});
 });
 it("filtra o esforço do operador sem incluir a fila de outro responsável",()=>{const d=build({operatorId:"v",tickets:[ticket({assignedToId:"u",resolvedAt:"2026-12-15T14:00Z",resolvedById:"v",resolutions:[{at:"2026-12-15T14:00Z",userId:"v"}]})]});expect(d.summary).toMatchObject({whatsappOpen:0,whatsappReceived:0,whatsappResolved:1});});
 it("recorta cronômetros e tempo de tela ao período sem incluir espera ou sessões sem cliente",()=>{
  const d=build({entries:[entry({startedAt:"2026-12-15T02:00Z",endedAt:"2026-12-15T04:00Z",seconds:7200})],sessions:[{clientId:null,userId:"u",userName:"Ana",pageKey:"whatsapp",startedAt:"2026-12-15T12:00Z",lastSeenAt:"2026-12-15T16:00Z",activeSeconds:12000}]});
  expect(d.summary.taskSeconds).toBe(3600);expect(d.summary.serviceSeconds).toBe(0);
 });
 it("mantém esforço em andamento identificado e protege a planilha de fórmulas",()=>{
  const d=build({clients:[{...clients[0],name:"=HYPERLINK(\"x\")"}],entries:[entry({endedAt:null,startedAt:"2026-12-15T17:00Z"})]});
  expect(d.summary.runningSeconds).toBe(3600);expect(clientDemandCSV(d)).toContain("'=HYPERLINK");
 });
});

it("consolida tempo, tickets e colaboradores das cinco empresas e mantém composição por CNPJ",()=>{
 const group=CLIENT_GROUPS[0],units=group.clientIds.map((id,i)=>({id,name:"Unidade "+i,active:true,team:"Equipe",document:"Documento "+i}));
 const d=build({clients:units,entries:units.map((c,i)=>entry({id:"e"+i,clientId:c.id})),tickets:units.map((c,i)=>ticket({id:"t"+i,clientId:c.id}))});
 expect(d.clients).toHaveLength(1);expect(d.clients[0]).toMatchObject({id:group.id,name:group.name,taskSeconds:6000,totalSeconds:6000,whatsappOpen:5,whatsappReceived:5,share:100});
 expect(d.clients[0].units.map(c=>c.id)).toEqual([...group.clientIds]);expect(d.operators[0].clients).toBe(1);
 expect(d.clients[0].operators[0]).toMatchObject({clients:1,taskSeconds:6000,whatsappOpen:5});expect(clientDemandCSV(d)).toContain("Grupo JadLog");
});
it("desconta sobreposição de atendimento entre empresas do mesmo grupo e colaborador",()=>{
 const units=CLIENT_GROUPS[0].clientIds.slice(0,2).map((id,i)=>({id,name:"Unidade "+i,active:true,team:null}));
 const d=build({clients:units,entries:[entry({clientId:units[0].id})],sessions:[{clientId:units[1].id,userId:"u",userName:"Ana",pageKey:"whatsapp",startedAt:"2026-12-15T12:00Z",lastSeenAt:"2026-12-15T12:20Z",activeSeconds:1200}]});
 expect(d.summary).toMatchObject({taskSeconds:1200,serviceSeconds:0,overlapSeconds:1200,totalSeconds:1200});
});
