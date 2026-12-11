import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({extract:vi.fn(),ocr:vi.fn()}));
vi.mock("../pdf-reader.client",()=>({extractPdfLines:m.extract}));
vi.mock("../image-reader.client",()=>({extractCardInvoiceImageText:m.ocr,isCardInvoiceImage:(file:File)=>file.type==="image/png"}));
import {parseSicoobInvoice} from "./sicoob-parser";
const lines=["Vencimento: 11/11/2026","Movimentos","01/10 LOJA 20,00","Total da fatura 20,00"].map((text,i)=>({page:1,y:100-i*8,text}));
beforeEach(()=>{vi.clearAllMocks();m.extract.mockResolvedValue(lines);m.ocr.mockResolvedValue(lines.map(l=>l.text).join("\n"));});
it("reuses native PDF lines from the dispatcher instead of rerunning OCR or reopening the PDF",async()=>{
 const result=await parseSicoobInvoice({name:"invoice.pdf",type:"application/pdf"} as File,undefined,lines);
 expect(result.invoiceTotal).toBe(20);expect(m.extract).not.toHaveBeenCalled();expect(m.ocr).not.toHaveBeenCalled();
});
it("keeps actual mismatches visible rather than silently replacing native PDF values",async()=>{
 const result=await parseSicoobInvoice({name:"invoice.pdf",type:"application/pdf"} as File,undefined,[...lines.slice(0,-1),{page:1,y:0,text:"Total da fatura 30,00"}]);
 expect(result.items[0].amount).toBe(20);expect(result.warnings.join(" ")).toContain("-10,00");expect(m.ocr).not.toHaveBeenCalled();
});
it("retains local OCR support for images with an explicit review warning",async()=>{
 const result=await parseSicoobInvoice({name:"invoice.png",type:"image/png"} as File);
 expect(m.ocr).toHaveBeenCalledOnce();expect(result.invoiceTotal).toBe(20);expect(result.warnings[0]).toContain("OCR");
});
