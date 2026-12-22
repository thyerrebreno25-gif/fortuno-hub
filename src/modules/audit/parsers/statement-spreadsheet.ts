import type {AuditMovement} from "../types";
import {auditDate} from "../period";
const fold=(value:unknown)=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim().toUpperCase();
function date(value:unknown){const text=String(value??"").trim(),match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);return auditDate(match?`${match[3]}-${match[2]}-${match[1]}`:text);}
function number(value:unknown):number|null{if(typeof value==="number")return Number.isFinite(value)?value:null;const text=String(value??"").trim().replace(/R\$|\s/g,"");if(!text)return null;const n=Number(text.includes(",")?text.replace(/\./g,"").replace(",","."):text);return Number.isFinite(n)?n:null;}
export function parseStatementSpreadsheetRows(table:unknown[][]):AuditMovement[]{
 const headerIndex=table.findIndex(row=>row.some(cell=>fold(cell)==="DATA MOVIMENTO")&&row.some(cell=>fold(cell)==="DESCRICAO"));
 if(headerIndex<0)throw Error("Este arquivo não é o Extrato de Movimentações do Conta Azul: cabeçalho Data movimento/Descrição não encontrado.");
 const header=table[headerIndex].map(fold),column=(name:string)=>header.indexOf(fold(name));
 for(const name of ["Data movimento","Descrição","Valor (R$)","Situação"])if(column(name)<0)throw Error(`O extrato não informou a coluna ${name}. Nenhuma linha foi liberada para análise.`);
 const categoryColumns=header.flatMap((name,index)=>/^CATEGORIA \d+$/.test(name)?[index]:[]);
 if(!categoryColumns.length)throw Error("O extrato não informou as categorias dos movimentos.");
 const movements:AuditMovement[]=[];
 for(let index=headerIndex+1;index<table.length;index++){
  const row=table[index];if(!row.some(cell=>String(cell??"").trim()))continue;
  const at=(name:string)=>row[column(name)],movementDate=date(at("Data movimento")),amount=number(at("Valor (R$)")),description=String(at("Descrição")??"").trim();
  if(!movementDate||amount===null||!description)throw Error(`A linha ${index+1} do extrato não tem data, descrição ou valor válido. A leitura foi interrompida para não omitir movimentos.`);
  const categories=categoryColumns.map(col=>String(row[col]??"").trim()).filter(Boolean);
  const allocations=categoryColumns.flatMap(col=>{const name=String(row[col]??"").trim(),value=number(row[column("Valor na "+header[col].toLowerCase())]);return name&&value!==null?[{name,amount:value}]:[];});
  const rawCompetence=at("Data de competência"),competenceDate=rawCompetence?date(rawCompetence):null;
  if(rawCompetence&&!competenceDate)throw Error(`Competência inválida na linha ${index+1}.`);
  movements.push({id:`statement-row-${index+1}`,date:movementDate,description,counterparty:String(at("Nome do fornecedor/cliente")??"").trim()||null,category:categories[0]||null,categories,categoryAllocations:allocations,competenceDate,accountName:String(at("Conta bancária")??"").trim()||null,situation:String(at("Situação")??"").trim()||null,amount,balance:number(at("Saldo conta (R$)")),monthKey:movementDate.slice(0,7),sourcePage:1,sourceText:`Linha ${index+1} do Extrato de Movimentações · ${movementDate} · ${description} · ${amount}`});
 }
 if(!movements.length)throw Error("O extrato não possui movimentos para analisar.");
 return movements;
}
export async function parseStatementSpreadsheet(file:File){
 const XLSX=await import("xlsx"),workbook=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:false});
 if(workbook.SheetNames.length!==1)throw Error("Envie a exportação original do Extrato de Movimentações, com uma planilha, para evitar omissão de abas.");
 return parseStatementSpreadsheetRows(XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]],{header:1,raw:true,defval:""}));
}
