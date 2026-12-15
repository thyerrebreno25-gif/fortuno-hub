"use client";
import {CONTRACT_PAGE_LIMIT,CONTRACT_TEXT_LIMIT} from "./contract-reading";
import type {DocumentLine} from "./parsers";
export type ContractPdfReading={lines:DocumentLine[];totalPages:number;ocrPages:number[];lowConfidencePages:number[]};
export async function readContractPdf(file:File,options:{password?:string;signal?:AbortSignal;onProgress?:(message:string)=>void}={}):Promise<ContractPdfReading>{
 const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
 pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
 let task;let worker:Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>>|undefined;
 const check=()=>{if(options.signal?.aborted)throw new Error("Leitura cancelada. Nenhum novo contrato foi salvo.");};
 const cancel=()=>{void worker?.terminate();};
 try{
  check();task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),password:options.password||undefined});
  const pdf=await task.promise;
  if(pdf.numPages>CONTRACT_PAGE_LIMIT)throw new Error("O contrato ultrapassa "+CONTRACT_PAGE_LIMIT+" páginas. Divida o documento; nenhuma página foi ignorada.");
  const result:ContractPdfReading={lines:[],totalPages:pdf.numPages,ocrPages:[],lowConfidencePages:[]};
  options.signal?.addEventListener("abort",cancel,{once:true});
  for(let number=1;number<=pdf.numPages;number++){
   check();options.onProgress?.("Lendo página "+number+" de "+pdf.numPages+"…");
   const page=await pdf.getPage(number),content=await page.getTextContent();
   const groups=new Map<number,Array<{x:number;text:string}>>();
   for(const item of content.items){if(!("str" in item)||!item.str.trim())continue;const y=Math.round(item.transform[5]/2)*2;const row=groups.get(y)||[];row.push({x:item.transform[4],text:item.str});groups.set(y,row);}
   let lines=[...groups.entries()].sort(([a],[b])=>b-a).map(([,row])=>row.sort((a,b)=>a.x-b.x).map(i=>i.text).join(" ").replace(/\s+/g," ").trim()).filter(Boolean);
   if(lines.join("").replace(/\s/g,"").length<80){
    options.onProgress?.("Reconhecendo imagem · página "+number+" de "+pdf.numPages+"…");
    if(!worker){const {createWorker,PSM}=await import("tesseract.js");worker=await createWorker("por");await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO,preserve_interword_spaces:"1"});}
    check();const base=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(3,2200/Math.max(base.width,base.height))}),canvas=document.createElement("canvas");
    try{
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     const context=canvas.getContext("2d",{willReadFrequently:true});if(!context)throw new Error("Não foi possível preparar a página "+number+" para OCR.");
     await page.render({canvas,canvasContext:context,viewport,background:"#ffffff"}).promise;
     const recognized=await worker.recognize(canvas,{rotateAuto:true},{text:true});check();
     lines=recognized.data.text.split(/\r?\n/).map(t=>t.replace(/\s+/g," ").trim()).filter(Boolean);
     result.ocrPages.push(number);if(recognized.data.confidence<65)result.lowConfidencePages.push(number);
    }finally{canvas.width=1;canvas.height=1;}
   }
   if(!lines.length)throw new Error("Não foi possível ler a página "+number+". Confira se a digitalização está legível; o contrato não foi enviado para a IA.");
   result.lines.push(...lines.map(text=>({page:number,text})));
   if(result.lines.reduce((sum,line)=>sum+line.text.length,0)>CONTRACT_TEXT_LIMIT)throw new Error("Texto muito extenso para uma leitura completa. Divida o contrato; nenhum trecho foi cortado.");
   page.cleanup();
  }
  return result;
 }catch(error){check();if(error instanceof Error&&error.name==="PasswordException")throw new Error("O PDF é protegido. Informe a senha correta.");throw error;
 }finally{options.signal?.removeEventListener("abort",cancel);if(worker)await worker.terminate().catch(()=>undefined);if(task)await task.destroy();}
}
