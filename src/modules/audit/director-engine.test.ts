import {expect,it} from "vitest";
import {analyzeDirectorStandard,type DirectorFact} from "./director-engine";
const row=(change:Partial<DirectorFact>={}):DirectorFact=>({ref:"one",date:"2026-11-10",competenceDate:"2026-11-01",dueDate:"2026-11-10",description:"Serviço",counterparty:"Fornecedor",amount:-100,categories:["Serviços"],...change});
const analyze=(rows:DirectorFact[],historyStart="2026-01-01")=>analyzeDirectorStandard({rows,start:"2026-11-01",end:"2026-11-30",historyStart,source:"FINANCIAL_EXPORT",clientName:"Empresa Exemplo"});
it("uses past months for comparison without reporting their isolated settled problems as current adjustments",()=>{
 const result=analyze([row({ref:"old-resgate",date:"2026-10-10",amount:50000,description:"Resgate CDB",categories:["Receitas"]}),row({ref:"future-resgate",date:"2026-12-01",amount:50000,description:"Resgate CDB",categories:["Receitas"]}),row({ref:"old-asset",date:"2026-10-15",amount:-90000,description:"Compra equipamento",categories:["Compra de Materiais"]}),row()]);
 expect(result.findings.some(f=>["DIRECTOR_TRANSFER","DIRECTOR_CAPEX"].includes(f.ruleCode))).toBe(false);
 expect(result.context.currentRecords).toBe(1);
});
it("detects investment rescaters in income while preserving legitimate small interest and never changing entries",()=>{
 const rows=[row({amount:197723.24,description:"REND.FACIL",categories:["Rendimentos de Aplicações"]}),row({ref:"interest",amount:.24,description:"Rendimento automático",categories:["Rendimentos de Aplicações"]})],before=JSON.stringify(rows),result=analyze(rows);
 expect(result.findings.find(f=>f.ruleCode==="DIRECTOR_TRANSFER")?.amount).toBe(197723.24);expect(JSON.stringify(rows)).toBe(before);
});
it("separates card credits, potential asset purchases and reserves without calling them confirmed errors",()=>{
 const result=analyze([row({amount:13473.48,accountName:"Cartão Itaú",accountType:"CARTAO_CREDITO",categories:["Receitas a Identificar"]}),row({ref:"asset",amount:-220000,description:"Compra equipamento",categories:["Compra de Materiais"]})]);
 expect(result.findings.map(f=>f.ruleCode)).toContain("DIRECTOR_CARD_CREDIT");expect(result.findings.find(f=>f.ruleCode==="DIRECTOR_CAPEX")?.amount).toBe(220000);expect(result.findings.every(f=>!f.description.includes("excluir automaticamente"))).toBe(true);
});
it("does not treat routine card/acquirer installments as duplicate bank payments",()=>{
 const rows=[row({ref:"a",accountName:"Cielo",accountType:"MEIOS_RECEBIMENTO",amount:249.25}),row({ref:"b",date:"2026-11-11",accountName:"Cielo",accountType:"MEIOS_RECEBIMENTO",amount:249.25})];expect(analyze(rows).findings.some(f=>f.ruleCode==="DIRECTOR_DUPLICATE")).toBe(false);
 expect(analyze(rows.map(r=>({...r,accountName:"Banco",accountType:"CONTA_CORRENTE"}))).findings.some(f=>f.ruleCode==="DIRECTOR_DUPLICATE")).toBe(true);
});
it("marks unreturned bank fields and missing competence as unavailable rather than empty or compliant",()=>{
 const result=analyze([row({competenceDate:null,accountProvided:false})]);expect(result.findings.some(f=>f.ruleCode==="DIRECTOR_BANK_ACCOUNT")).toBe(false);expect(result.coverage.find(c=>c.code==="BANK_ACCOUNT")?.status).toBe("REQUIRES_DATA");expect(result.coverage.find(c=>c.code==="COMPETENCE")?.status).toBe("REQUIRES_DATA");
 expect(analyze([row({accountProvided:true,accountName:null})]).findings.some(f=>f.ruleCode==="DIRECTOR_BANK_ACCOUNT")).toBe(true);
});
it("keeps split-category values separate and refuses to count a whole entry in every category",()=>{
 const historical=Array.from({length:6},(_,i)=>row({ref:`h${i}`,date:`2026-${String(i+5).padStart(2,"0")}-10`,amount:-10000,categories:["A","B"],categoryAllocations:[{name:"A",amount:-6000},{name:"B",amount:-4000}]}));
 const current=row({ref:"current",amount:-30000,categories:["A","B"],categoryAllocations:[{name:"A",amount:-18000},{name:"B",amount:-12000}]});
 const result=analyze([...historical,current]);expect(result.context.horizontal.find(c=>c.category==="A")?.current).toBe(18000);expect(result.context.horizontal.find(c=>c.category==="B")?.current).toBe(12000);
 const absent=analyze([...historical,{...current,categoryAllocations:undefined}]);expect(absent.context.horizontal.some(c=>c.current===30000)).toBe(false);
});
it("does not use three missing source months as zero in a six-month average",()=>{
 const result=analyze([row({ref:"h",date:"2026-10-01",amount:-1000}),row({amount:-50000})],"2026-10-01");expect(result.context.horizontal).toEqual([]);expect(result.coverage.find(c=>c.code==="HORIZONTAL")?.status).toBe("PARTIAL");
});
