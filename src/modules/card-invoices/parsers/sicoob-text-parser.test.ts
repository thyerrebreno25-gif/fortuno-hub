import {expect,it} from "vitest";
import {parseSicoobInvoiceLines} from "./sicoob-text-parser";
import type {PdfTextLine} from "../pdf-reader.client";
const source=(texts:string[]):PdfTextLine[]=>texts.map((text,i)=>({page:1,y:1000-i*8,text}));
it("keeps real repeated purchases and merchants whose names start with TOTAL",()=>{
 const result=parseSicoobInvoiceLines(source(["SICOOB Vencimento: 11/11/2026","Movimentos","GASTOS DE CLIENTE TESTE (1111)","13/04 TOTAL LOJA TESTE 07/12 BRASILIA 116,66","16/10 RESTAURANTE BRASILIA 30,00","16/10 RESTAURANTE BRASILIA 30,00","TOTAL 176,66","Total da fatura 176,66"]));
 expect(result.items).toHaveLength(3);expect(result.items.map(i=>i.amount)).toEqual([116.66,30,30]);expect(result.warnings).toEqual([]);
 expect(result.items.every(i=>i.cardLastDigits==="1111")).toBe(true);
});
it("reads foreign currency continuation as one real amount and preserves invoice credits",()=>{
 const result=parseSicoobInvoiceLines(source(["Vencimento: 11/11/2026","Movimentos","03/08 ANUIDADE (9032) 03/12 10,00","03/08 VANTAGEM PROGRESSIVA (9032) 03/12 -10,00","13/10 PAGAMENTO DEBITO EM CONTA -100,00","24/10 IOF OPERACAO EXTERIOR 18,00","GASTOS DE CLIENTE (2222)","24/10 SERVICO INTERNACIONAL SINGAPORE","US$ 102,09 U$ 102,09 V.DOL 5,0377 514,30","TOTAL 514,30","Total da fatura 532,30","Saldo total R$ 532,30"]));
 expect(result.items.filter(i=>i.exportable).reduce((s,i)=>s+Math.round(i.amount*100),0)).toBe(53230);
 expect(result.items.find(i=>i.amount===-10)).toMatchObject({transactionType:"INVOICE_CREDIT",exportable:true});
 expect(result.items.find(i=>i.amount===-100)).toMatchObject({transactionType:"INVOICE_PAYMENT",exportable:false});
 expect(result.items.find(i=>i.amount===18)?.transactionType).toBe("INTERNATIONAL_IOF");
 expect(result.items.find(i=>i.amount===514.3)).toMatchObject({transactionType:"INTERNATIONAL_PURCHASE",cardLastDigits:"2222"});
 expect(result.warnings).toEqual([]);
});
it("keeps the card context across pages and does not merge neighboring dated transactions",()=>{
 const lines=source(["Vencimento: 11/11/2026","Movimentos","GASTOS DE CLIENTE (1111)","01/10 LOJA 20,00"]);
 lines.push({page:2,y:1000,text:"02/10 OUTRA LOJA 30,00"},{page:2,y:990,text:"TOTAL 50,00"},{page:2,y:980,text:"Total da fatura 50,00"});
 const result=parseSicoobInvoiceLines(lines);expect(result.items.map(i=>i.amount)).toEqual([20,30]);expect(result.items.map(i=>i.cardLastDigits)).toEqual(["1111","1111"]);expect(result.warnings).toEqual([]);
});
it("validates subtotals even when missing and extra amounts cancel in the grand total",()=>{
 const result=parseSicoobInvoiceLines(source(["Vencimento: 11/11/2026","Movimentos","GASTOS DE CLIENTE A (1111)","01/10 LOJA 20,00","TOTAL 30,00","GASTOS DE CLIENTE B (2222)","02/10 OUTRA LOJA 30,00","TOTAL 20,00","Total da fatura 50,00"]));
 expect(result.warnings.filter(w=>w.startsWith("Cartão final"))).toHaveLength(2);expect(result.invoiceTotal).toBe(50);
});
it("reports incomplete movements and exact signed discrepancies without inventing an adjustment",()=>{
 const result=parseSicoobInvoiceLines(source(["Vencimento: 11/11/2026","Movimentos","01/10 LOJA 20,00","02/10 OUTRO ESTABELECIMENTO","03/10 LOJA SEGUINTE 30,00","Total da fatura 60,00"]));
 expect(result.items.map(i=>i.amount)).toEqual([20,30]);expect(result.warnings.join(" ")).toContain("sem valor reconhecido");expect(result.warnings.join(" ")).toContain("-10,00");
});
it("excludes summary rates and checks conflicting stated totals",()=>{
 const result=parseSicoobInvoiceLines(source(["Vencimento: 11/11/2026","Movimentos","01/10 COMPRA 20,00","ENCARGOS FINANCEIROS","ROTATIVO 8,99 180,96 0,38 0,0082 200,95 13,48","Total da fatura 20,00","Saldo total R$ 21,00"]));
 expect(result.items).toHaveLength(1);expect(result.warnings.join(" ")).toContain("divergem");
});
