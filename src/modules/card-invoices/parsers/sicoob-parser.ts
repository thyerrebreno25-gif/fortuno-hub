import type {ParsedInvoice} from "../types";
import {extractPdfLines,type PdfTextLine} from "../pdf-reader.client";
import {extractCardInvoiceImageText,isCardInvoiceImage} from "../image-reader.client";
import {parseSicoobInvoiceLines} from "./sicoob-text-parser";
export {parseSicoobInvoiceLines} from "./sicoob-text-parser";

async function readSicoobByOcr(file:File,password?:string){
 if(isCardInvoiceImage(file))return extractCardInvoiceImageText(file);
 const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
 pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
 const loadingTask=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),password:password||undefined});
 const pdf=await loadingTask.promise;
 const {createWorker}=await import("tesseract.js"),worker=await createWorker("por"),texts:string[]=[];
 try{
  await worker.setParameters({preserve_interword_spaces:"1"});
  for(let number=1;number<=pdf.numPages;number++){
   const page=await pdf.getPage(number),viewport=page.getViewport({scale:3}),canvas=document.createElement("canvas");
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   const context=canvas.getContext("2d",{willReadFrequently:true});
   if(!context)throw new Error("Não foi possível preparar a página da fatura Sicoob para leitura.");
   await page.render({canvas,canvasContext:context,viewport}).promise;
   try{texts.push((await worker.recognize(canvas)).data.text||"");}finally{canvas.width=1;canvas.height=1;page.cleanup();}
  }
 }finally{await worker.terminate();await loadingTask.destroy();}
 return texts.join("\n");
}
export async function parseSicoobInvoice(file:File,password?:string,extracted?:PdfTextLine[]):Promise<ParsedInvoice>{
 const isPdf=file.name.toLowerCase().endsWith(".pdf")||file.type==="application/pdf";
 if(!isPdf&&!isCardInvoiceImage(file))throw new Error("O parser Sicoob aceita faturas em PDF, PNG, JPG, JPEG ou WebP.");
 if(isPdf){
  const lines=extracted||await extractPdfLines(file,password);
  if(lines.some(line=>/^\d{1,2}\/\d{1,2}\s/.test(line.text)&&/[\d.]+,\d{2}\s*$/.test(line.text))){
   // Do not replace incomplete native transactions to force a matching total.
   return parseSicoobInvoiceLines(lines);
  }
 }
 const text=await readSicoobByOcr(file,password);
 if(text.trim().length<50)throw new Error("O arquivo Sicoob foi aberto, mas não há texto legível suficiente para leitura.");
 const lines=text.split(/\r?\n/).map((text,index)=>({page:1,y:-index,text}));
 const result=parseSicoobInvoiceLines(lines);
 return {...result,warnings:["Leitura por OCR: confira os valores, as datas e os subtotais antes de enviar.",...result.warnings]};
}
