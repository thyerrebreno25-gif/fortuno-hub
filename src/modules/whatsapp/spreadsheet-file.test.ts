import {expect,it} from 'vitest';
import * as XLSX from 'xlsx';
import {checkedWhatsAppFileInfo,normalizeWhatsAppSpreadsheet,spreadsheetPackageExtension} from './spreadsheet-file';
import {WHATSAPP_FILE_ACCEPT} from './outbound-files';

function workbook(bookType:'xlsx'|'xlsm'|'xlsb'|'xls'='xlsx'){
 const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Descrição','Valor'],['Teste',42]]),'Dados');
 return new Uint8Array(XLSX.write(book,{type:'buffer',bookType}));
}
it('recognizes an XLSX export named XLS and preserves all workbook bytes on selection',async()=>{
 const bytes=workbook(),file=new File([bytes],'Despesas.xls',{type:'application/vnd.ms-excel',lastModified:123});
 const normalized=await normalizeWhatsAppSpreadsheet(file);
 expect(normalized.name).toBe('Despesas.xlsx');expect(normalized.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 expect(normalized.lastModified).toBe(123);expect(new Uint8Array(await normalized.arrayBuffer())).toEqual(bytes);
 expect(XLSX.read(await normalized.arrayBuffer()).Sheets.Dados.B2.v).toBe(42);
});
it.each(['xlsx','xlsm','xlsb'] as const)('recognizes %s packages and includes them in the picker',type=>{
 const bytes=workbook(type),expected=type==='xlsm'?'xlsx':type; // A macro-free XLSM package contains no VBA project.
 expect(spreadsheetPackageExtension(bytes)).toBe(expected);expect(WHATSAPP_FILE_ACCEPT.split(',')).toContain('.'+type);
 expect(checkedWhatsAppFileInfo('Planilha.xls',bytes)).toMatchObject({name:'Planilha.'+expected,type:'document'});
});
it('keeps genuine legacy XLS files as XLS with the canonical MIME',async()=>{
 const bytes=workbook('xls'),file=new File([bytes],'Antiga.XLS',{type:'application/octet-stream'});
 const normalized=await normalizeWhatsAppSpreadsheet(file);expect(normalized.name).toBe('Antiga.XLS');expect(normalized.type).toBe('application/vnd.ms-excel');expect(new Uint8Array(await normalized.arrayBuffer())).toEqual(bytes);
});
it('corrects missing browser MIME and leaves other attachment types unchanged',async()=>{
 const file=new File([workbook()],'Arquivo.xlsx');expect((await normalizeWhatsAppSpreadsheet(file)).type).toContain('spreadsheetml.sheet');
 const pdf=new File(['%PDF-1.7'],'nota.pdf');expect(await normalizeWhatsAppSpreadsheet(pdf)).toBe(pdf);
});
it('does not accept an arbitrary ZIP or executable merely renamed to XLS',()=>{
 const other=workbook();const marker=new TextEncoder().encode('xl/workbook.xml');
 // Replace every workbook entry name without modifying directory offsets.
 for(let pos=0;pos<=other.length-marker.length;pos++)if(marker.every((value,index)=>other[pos+index]===value))other[pos]=0x79;
 expect(spreadsheetPackageExtension(other)).toBeNull();expect(()=>checkedWhatsAppFileInfo('Arquivo.xls',other)).toThrow('conteúdo');
 expect(()=>checkedWhatsAppFileInfo('Arquivo.xls',new TextEncoder().encode('MZinvalid'))).toThrow('conteúdo');
});
it('safely rejects truncated or inconsistent ZIP directory metadata',()=>{
 const bytes=workbook();for(const length of [0,1,21,100,bytes.length-1])expect(spreadsheetPackageExtension(bytes.slice(0,length))).toBeNull();
 const broken=bytes.slice(),view=new DataView(broken.buffer);view.setUint32(broken.length-22+16,0xfffffff0,true);expect(spreadsheetPackageExtension(broken)).toBeNull();
});
