import {beforeEach,afterEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({request:vi.fn()}));vi.mock("server-only",()=>({}));vi.mock("@/modules/purchase-invoices/server/conta-azul",()=>({contaAzulRequest:m.request}));
import {auditTransitoryBalances,auditAccountBalances} from "./transitory-balances";
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-01T12:00:00Z"));m.request.mockReset();m.request.mockImplementation(async(_client:string,path:string)=>{
 if(path.includes("contas-financeiras?"))return {itens:[{id:"a",nome:"Cielo",tipo:"MEIOS_RECEBIMENTO"},{id:"b",nome:"XP",tipo:"INVESTIMENTO"},{id:"c",nome:"Inter",tipo:"CONTA_CORRENTE"}],itens_totais:3};
 if(path.endsWith("saldo-atual"))return {saldo_atual:100};
 if(path.includes("/contas-a-receber?"))return {itens:[{id:"p"}],itens_totais:1};
 if(path.includes("/baixas?"))return [{id:"settle",data_pagamento:"2026-11-01",conta_financeira:"a",valor_composicao:{valor_liquido:100}}];
 return {itens:[],itens_totais:0};
 });});afterEach(()=>vi.useRealTimers());
it("reconstructs the closing balance only for transit accounts using the public API",async()=>{const balances=await auditTransitoryBalances("c","2026-10-31");expect(balances).toHaveLength(1);expect(balances[0]).toMatchObject({name:"Cielo",balanceCents:0,method:"RECONSTRUCTED"});expect(m.request.mock.calls.every(([,path])=>!path.includes("eventos-financeiros")&&!path.includes("1900-01-01"))).toBe(true);const call=m.request.mock.calls.find(([,path])=>path.includes("contas-a-receber?"))!;const query=new URL(call[1],"https://api.test").searchParams;expect(query.get("data_pagamento_de")).toBe("2026-11-01");expect(query.get("data_alteracao_de")).toBe("2026-11-01T00:00:00");});
it("does not label an intraday balance as the closing balance",async()=>{expect((await auditTransitoryBalances("c","2026-11-01"))[0].balanceCents).toBeNull();expect(m.request).toHaveBeenCalledTimes(1);});
it("preserves a provider failure as unavailable",async()=>{const impl=m.request.getMockImplementation()!;m.request.mockImplementation((client:string,path:string)=>path.endsWith("saldo-atual")?Promise.reject(new Error("unavailable")):impl(client,path));expect((await auditTransitoryBalances("c","2026-10-31"))[0].balanceCents).toBeNull();});
it("returns closing balances for banks and investments as well as acquirers, with independent failures",async()=>{
 const impl=m.request.getMockImplementation()!;m.request.mockImplementation((client:string,path:string)=>path.includes("/b/saldo-atual")?Promise.reject(Error("API indisponível")):impl(client,path));
 const rows=await auditAccountBalances("c","2026-10-31");expect(rows).toHaveLength(3);expect(rows.find(r=>r.id==="a")).toMatchObject({balanceCents:0,method:"RECONSTRUCTED",reference:"CLOSING",date:"2026-10-31"});expect(rows.find(r=>r.id==="b")).toMatchObject({balanceCents:null,method:"UNAVAILABLE",reference:"CLOSING"});expect(rows.find(r=>r.id==="c")).toMatchObject({balanceCents:10000,method:"RECONSTRUCTED",date:"2026-10-31"});
});
it("carries the last November balance to November 30 and rolls back later December activity",async()=>{
 vi.setSystemTime(new Date("2026-12-21T12:00:00Z"));
 m.request.mockImplementation(async(_client:string,path:string)=>{
  if(path.includes("contas-financeiras?"))return {itens:[{id:"a",nome:"Inter",tipo:"CONTA_CORRENTE"}],itens_totais:1};
  if(path.endsWith("saldo-atual"))return {saldo_atual:170};
  if(path.includes("/contas-a-receber?"))return {itens:[{id:"receipt"}],itens_totais:1};
  if(path.includes("/contas-a-pagar?"))return {itens:[{id:"payment"}],itens_totais:1};
  if(path.includes("id_parcela=receipt"))return [{id:"r0",data_pagamento:"2026-11-26",conta_financeira:"a",valor_composicao:{valor_liquido:100}},{id:"r1",data_pagamento:"2026-12-03",conta_financeira:"a",valor_composicao:{valor_liquido:50}}];
  if(path.includes("id_parcela=payment"))return [{id:"p1",data_pagamento:"2026-12-10",conta_financeira:"a",valor_composicao:{valor_liquido:30}}];
  return {itens:[],itens_totais:0};
 });
 const [balance]=await auditAccountBalances("c","2026-11-30");
 expect(balance).toMatchObject({date:"2026-11-30",reference:"CLOSING",method:"RECONSTRUCTED",balanceCents:15000});
 const calls=m.request.mock.calls.filter(([,path])=>path.includes("/contas-a-"));
 for(const [,path] of calls){const q=new URL(path,"https://api.test").searchParams;expect(q.get("data_pagamento_de")).toBe("2026-12-01");expect(q.has("data_vencimento_de")).toBe(false);}
});
it("shares movement reads across accounts but independently rechecks each live balance",async()=>{
 await auditAccountBalances("c","2026-10-31");
 expect(m.request.mock.calls.filter(([,p])=>p.includes("/contas-a-receber?"))).toHaveLength(1);
 expect(m.request.mock.calls.filter(([,p])=>p.endsWith("saldo-atual"))).toHaveLength(6);
});
it("does not substitute a live balance when the closing movement list is incomplete",async()=>{
 const impl=m.request.getMockImplementation()!;m.request.mockImplementation((c:string,p:string)=>p.includes("/contas-a-pagar?")?{itens:[],itens_totais:2}:impl(c,p));
 expect((await auditAccountBalances("c","2026-10-31")).every(r=>r.balanceCents===null&&r.method==="UNAVAILABLE"&&r.reference==="CLOSING")).toBe(true);
});
