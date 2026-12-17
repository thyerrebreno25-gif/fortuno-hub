import {whatsappFileInfo,WhatsAppFileError} from "./outbound-files";
export function broadcastImageInfo(name:string,size:number){
 const info=whatsappFileInfo(name,size);
 if(info.type!=="image"||size>5*1024*1024)throw new WhatsAppFileError("Selecione uma imagem JPG, PNG, WebP ou GIF de até 5 MB.");
 return info;
}
