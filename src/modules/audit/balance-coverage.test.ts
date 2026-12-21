import {expect,it} from "vitest";
import {closingBalanceCoverage} from "./balance-coverage";
it("does not count a current balance or a different closing date as the selected historical closing",()=>{
 const base={id:"a",name:"Banco",type:"CONTA_CORRENTE",date:"2026-11-30",method:"RECONSTRUCTED",reference:"CLOSING" as const,balanceCents:0};
 expect(closingBalanceCoverage([base,{...base,id:"b",method:"CURRENT",reference:"CURRENT"},{...base,id:"c",date:"2026-10-31"},{...base,id:"d",balanceCents:null,reason:"Leitura incompleta"}],"2026-11-30")).toEqual({date:"2026-11-30",total:4,confirmed:1,unavailable:3,reasons:["Leitura incompleta"]});
 expect(closingBalanceCoverage(null,"2026-11-30")).toBeNull();
});
