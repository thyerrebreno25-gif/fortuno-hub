import {whatsappFileInfo,validFileContent,WhatsAppFileError} from './outbound-files';
export const WHATSAPP_COMMENT_IMAGE_ACCEPT='.jpg,.jpeg,.png,.webp,.gif';
export function whatsappCommentImageInfo(name:string,size:number){
 const info=whatsappFileInfo(name,size);
 if(info.type!=='image')throw new WhatsAppFileError('Comentários internos aceitam imagens JPG, PNG, WebP e GIF.');
 return info;
}
export function checkedCommentImage(name:string,bytes:Uint8Array){
 const info=whatsappCommentImageInfo(name,bytes.length);
 if(!validFileContent(name,bytes))throw new WhatsAppFileError('O conteúdo não corresponde ao formato da imagem.');
 return info;
}
