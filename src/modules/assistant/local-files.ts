import {z} from "zod";
import {assistantFileIntent} from "./file-intent";
import type {AssistantUploadedFile} from "./files";
const localFiles=z.array(z.object({name:z.string().min(1).max(255),size:z.number().int().positive().max(15*1024*1024),type:z.string().max(150)})).max(5);
export function parseLocalAssistantFiles(value:unknown,prompt:string):AssistantUploadedFile[]{
 const rows=localFiles.parse(value);
 return rows.map(file=>{const intent=assistantFileIntent(file.name,prompt);if(!intent)throw new Error("O arquivo não possui leitor identificado. Anexe-o para análise.");return {...file,readerIntent:intent};});
}
