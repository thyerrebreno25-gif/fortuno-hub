import {expect,it,vi} from "vitest";
vi.mock("@/lib/prisma",()=>({prisma:{}}));
import {documentAuditReading} from "./document-reading";
import {auditReadingSegments} from "../batch-model";
const movement={id:"1",date:"2026-11-10",description:"Aluguel",counterparty:null,category:"Locação",situation:null,amount:-1000,balance:null,monthKey:"2026-11",sourcePage:2,sourceText:"10/11 Aluguel -1.000,00"};
it("preserves signed statement amounts and page evidence without turning DRE aggregates into movements",()=>{
 const reading=documentAuditReading("client","2026-09-01","2026-11-30",{movements:[movement],dre:{rows:[{category:"Aluguel",values:{"2026-09":1000,"2026-10":1000,"2026-11":1000},level:1,sourcePage:1,sourceText:"Aluguel 1000 1000 1000"}],months:["2026-09","2026-10","2026-11"],company:"Cliente"}});
 expect(reading.basis).toBe("movimentacao");expect(reading.documentEntries).toHaveLength(1);expect(reading.documentEntries?.[0]).toMatchObject({amount:-1000,sourcePage:2});expect(reading.documentEntries?.[0]).not.toHaveProperty("paid");expect(reading.documentEntries?.[0]).not.toHaveProperty("dueDate");expect(new Set(reading.rows.map(r=>r.ref)).size).toBe(1);expect(auditReadingSegments(reading.rows).flat()).toHaveLength(1);
});
it("rejects absent, truncated or invalid source data instead of producing an empty AI approval",()=>{
 for(const body of [{movements:[]},{movements:[{...movement,amount:"1000"}]},{movements:[{...movement,date:"2026-02-31"}]}])expect(()=>documentAuditReading("c","2026-11-01","2026-11-30",body)).toThrow();
});
it("accepts both exact period boundaries and rejects even one movement outside the selected period",()=>{
 const at=(date:string)=>({...movement,id:date,date,monthKey:date.slice(0,7)});
 const reading=documentAuditReading("c","2026-11-01","2026-11-30",{movements:[at("2026-11-01"),at("2026-11-26"),at("2026-11-30")]});
 expect(reading.documentEntries).toHaveLength(3);
 for(const date of ["2026-10-31","2026-12-01"])expect(()=>documentAuditReading("c","2026-11-01","2026-11-30",{movements:[movement,at(date)]})).toThrow("fora do período");
 expect(()=>documentAuditReading("c","2026-11-31","2026-12-01",{movements:[movement]})).toThrow("período");
 expect(()=>documentAuditReading("c","2026-11-01","2026-11-30",{movements:[movement],dre:{months:["2026-12"],company:null,rows:[]}})).toThrow("competências fora do período");
});

it("keeps the upload size boundary while accepting the complete trusted MCP reading",()=>{const movements=Array.from({length:750},(_,i)=>({...movement,id:String(i),sourceText:"x".repeat(5000)}));expect(()=>documentAuditReading("c","2026-11-01","2026-11-30",{movements})).toThrow("limite");const reading=documentAuditReading("c","2026-11-01","2026-11-30",{movements},{trustedSource:true});expect(reading.documentEntries).toHaveLength(750);});
