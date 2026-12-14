import {internalText} from "./internal-plan";
export const NOTION_BANKS=["banco do brasil","mercado pago","bradesco","santander","nubank","sicoob","sicredi","itau","inter","caixa","cora","safra","btg","c6","bs2","brb"];
export function requestedNotionBank(query:string){const text=internalText(query);return NOTION_BANKS.find(bank=>new RegExp("\\b"+bank+"\\b").test(text));}
export function notionAccessQuery(query:string){return /\b(?:acessos?|senhas?|login|logins|credenciais|bancari[oa]s?|agencia|conta|contas|pix)\b/.test(internalText(query));}
export function notionSectionPriority(title:string,query:string){
 const text=internalText(title),bank=requestedNotionBank(query);
 if(bank&&new RegExp("\\b"+bank+"\\b").test(text))return 100;
 if(/acess|senha|banc|credencia/.test(text))return 70;
 if(/dados|financeir|sistema/.test(text))return 30;
 return 0;
}
export function focusedNotionText(title:string,properties:Record<string,string>,blocks:Array<{type:string;text:string;depth?:number}>,query:string){
 const bank=requestedNotionBank(query),focused=notionAccessQuery(query);
 const meaningful=(text:string)=>/\b(?:agencia|conta|login|usuario|senha|chave|pix|operador|codigo|acesso|bradesco net|net empresa)\b/.test(internalText(text))&&text.includes(":");
 const titleMatches=Boolean(bank&&new RegExp("\\b"+bank+"\\b").test(internalText(title)));
 const selected:string[]=[];
 const topic=/\b(?:regime|tributario|tributacao)\b/.test(internalText(query))?"regime|tributa":/\b(?:contabilidade|contador)\b/.test(internalText(query))?"contabilidade|contador":null;
 const summary=/^(?:nome fantasia|razao social|cnpj|cpf|regime tributario|bancos utilizados|contas a pagar|contas a receber|supervisao|squad|escopo|janela|aviso|status)$/;
 for(const [key,value] of Object.entries(properties)){
  if(!value.trim())continue;
  if(!focused&&!bank&&(topic?new RegExp(topic).test(internalText(key)):summary.test(internalText(key)))||titleMatches&&/agencia|conta|login|usuario|senha|chave|pix|operador|codigo|acesso|cnpj|cpf|banco|url|site|observa|orienta/.test(internalText(key)))selected.push(key+": "+value);
 }
 if(topic&&!bank)return selected.join("\n");
 let heading=title,bankContext=titleMatches;
 for(const block of blocks){
  if(["child_page","child_database","link_to_page"].includes(block.type))continue;
  if(block.type.startsWith("heading_")){
   heading=block.text;
   if(requestedNotionBank(heading))bankContext=requestedNotionBank(heading)===bank;
   continue;
  }
  const text=block.text.trim();if(!text)continue;
  const mentioned=NOTION_BANKS.filter(b=>new RegExp("\\b"+b+"\\b").test(internalText(text)));
  if(bank){
   if(mentioned.length&& !mentioned.includes(bank)) {bankContext=false;continue;}
   if(mentioned.includes(bank)&&(/heading|toggle/.test(block.type)||meaningful(text)||text.includes("|")))bankContext=true;
   if(bankContext&&(titleMatches||meaningful(text)||text.includes("|")||/senha|login|acesso|banc/.test(internalText(heading))))selected.push(text);
  }else if(!focused||/acesso|senha|banc|sistema/.test(internalText(title+" "+heading))||meaningful(text))selected.push(text);
 }
 return [...new Set(selected)].join("\n");
}
