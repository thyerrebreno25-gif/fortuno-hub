import {expect,it} from "vitest";
import {auditReportAnalysis} from "./report-analysis";
it("keeps director-report AI coverage, limitations and unknown balances separate from zero",()=>{
 const result=auditReportAnalysis({batch:{aiComplete:true,analyzedRows:350,models:["model"]},batchAI:{summaries:["Conferir repasses"],limitations:["Saldo atual"]},accountBalances:[{id:"1",name:"Cielo",type:"MEIOS_RECEBIMENTO",date:"2026-12-21",balanceCents:null,method:"UNAVAILABLE"},{id:"2",name:"Cartão",type:"CARTAO_CREDITO",date:"2026-12-21",balanceCents:0,method:"CURRENT"},{id:"bad",balanceCents:"0"}]});
 expect(result.ai).toMatchObject({complete:true,analyzedRows:350,summaries:["Conferir repasses"]});expect(result.accountBalances.map(a=>a.balanceCents)).toEqual([null,0]);
});
