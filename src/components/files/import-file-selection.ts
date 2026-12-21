export type ImportFileRules={accept:string;formatsLabel:string;multiple?:boolean;maxFiles?:number;maxSize?:number};
type ImportFile=Pick<File,"name"|"type"|"size">;
export function importFileSelectionError(files:ImportFile[],rules:ImportFileRules):string|null{
 if(!files.length)return null;
 const limit=rules.multiple?rules.maxFiles:1;
 if(limit&&files.length>limit)return limit===1?"Selecione apenas um arquivo por vez.":`Selecione no máximo ${limit} arquivos por vez.`;
 const tokens=rules.accept.toLowerCase().split(",").map(t=>t.trim()).filter(Boolean);
 for(const file of files){
  const name=file.name.toLowerCase(),type=file.type.toLowerCase().split(";")[0];
  if(!tokens.some(token=>token.startsWith(".")?name.endsWith(token):token.endsWith("/*")?type.startsWith(token.slice(0,-1)):type===token))return `Formato não aceito: ${file.name}. Use ${rules.formatsLabel}.`;
  if(!file.size)return `O arquivo ${file.name} está vazio. Selecione um arquivo completo.`;
  if(rules.maxSize&&file.size>rules.maxSize)return `O arquivo ${file.name} excede o limite de ${Math.round(rules.maxSize/1024/1024)} MB.`;
 }
 return null;
}
