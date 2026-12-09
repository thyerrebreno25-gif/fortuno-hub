import {validFileContent,whatsappFileInfo,WhatsAppFileError} from './outbound-files';

/** Read ZIP directory names only. No workbook cells, macros or compressed data are executed/extracted. */
export function spreadsheetPackageExtension(bytes:Uint8Array):'xlsx'|'xlsm'|'xlsb'|null{
 if(bytes.length<22||bytes[0]!==0x50||bytes[1]!==0x4b)return null;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let end=-1;
 for(let pos=bytes.length-22;pos>=Math.max(0,bytes.length-65557);pos--){
  if(view.getUint32(pos,true)===0x06054b50&&pos+22+view.getUint16(pos+20,true)===bytes.length){end=pos;break;}
 }
 if(end<0||view.getUint16(end+4,true)!==0||view.getUint16(end+6,true)!==0)return null;
 const count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),start=view.getUint32(end+16,true);
 if(!count||count>10000||view.getUint16(end+8,true)!==count||size>2*1024*1024||start+size>end)return null;
 const names=new Set<string>(),decoder=new TextDecoder();let cursor=start;
 for(let n=0;n<count;n++){
  if(cursor+46>start+size||view.getUint32(cursor,true)!==0x02014b50)return null;
  const length=view.getUint16(cursor+28,true),extra=view.getUint16(cursor+30,true),comment=view.getUint16(cursor+32,true),next=cursor+46+length+extra+comment;
  if(!length||next>start+size)return null;
  names.add(decoder.decode(bytes.subarray(cursor+46,cursor+46+length)));cursor=next;
 }
 if(cursor!==start+size||!names.has('[Content_Types].xml')||!names.has('_rels/.rels'))return null;
 if(names.has('xl/workbook.xml')&&[...names].some(name=>/^xl\/worksheets\/[^/]+\.xml$/.test(name)))return names.has('xl/vbaProject.bin')?'xlsm':'xlsx';
 if(names.has('xl/workbook.bin')&&[...names].some(name=>/^xl\/worksheets\/[^/]+\.bin$/.test(name)))return 'xlsb';
 return null;
}

/** Canonicalize mislabeled Excel exports and retain the original bytes. Rechecked on the server. */
export function checkedWhatsAppFileInfo(name:string,bytes:Uint8Array){
 const original=whatsappFileInfo(name,bytes.length),extension=name.split('.').at(-1)!.toLowerCase();
 const excel=['xls','xlsx','xlsm','xlsb'].includes(extension)?spreadsheetPackageExtension(bytes):null;
 const info=excel?whatsappFileInfo(name.replace(/\.[^.]+$/,'.'+excel),bytes.length):original;
 if(!validFileContent(info.name,bytes))throw new WhatsAppFileError('O conteúdo do arquivo não corresponde ao formato informado.');
 return info;
}

export async function normalizeWhatsAppSpreadsheet(file:File):Promise<File>{
 if(!/\.(xls|xlsx|xlsm|xlsb)$/i.test(file.name))return file;
 const info=checkedWhatsAppFileInfo(file.name,new Uint8Array(await file.arrayBuffer()));
 return info.name===file.name&&info.mimeType===file.type?file:new File([file],info.name,{type:info.mimeType,lastModified:file.lastModified});
}
