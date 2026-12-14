import { internalText } from "./internal-plan";
export type ReaderIntent={reader:"INVOICE"|"STATEMENT"|"ACQUIRER"|"PURCHASE";href:string;label:string;bank?:string};
export function assistantFileIntent(name:string,prompt=""):ReaderIntent|null{
 const text=internalText(name+" "+prompt);
 if(/\.xml$/i.test(name))return {reader:"PURCHASE",href:"/notas-fiscais",label:"Notas de compra"};
 if(/\bextrato\b/.test(text)&&/\.(pdf|png|jpe?g|webp)$/i.test(name))return {reader:"STATEMENT",href:"/extratos",label:"Extratos"};
 if(/\b(?:adquirente|cielo|rede|pagarme|pagar me|ifood|alelo|pluxee|recebimentos)\b/.test(text)&&/\.(?:xlsx?|csv)$/i.test(name))return {reader:"ACQUIRER",href:"/adquirentes",label:"Adquirentes"};
 if(/fatura|cartao|cartoes/.test(text)&&/\.(pdf|png|jpe?g|webp)$/i.test(name)){
  const banks:[RegExp,string][]=[[/\bitau\b/,"Itaú"],[/sicoob/,"Sicoob"],[/sicredi/,"Sicredi"],[/bradesco/,"Bradesco"],[/unicred/,"Unicred"],[/nubank/,"Nubank"],[/\binter\b/,"Banco Inter"],[/banco do brasil/,"Banco do Brasil"],[/santander/,"Santander"],[/btg/,"BTG"],[/cora/,"Cora"],[/caixa/,"Caixa"]];
  return {reader:"INVOICE",href:"/faturas",label:"Faturas",bank:banks.find(([re])=>re.test(text))?.[1]};
 }
 return null;
}

export function explicitReaderIntent(reader:ReaderIntent["reader"],fileName:string):ReaderIntent|null{
 const specs:Record<ReaderIntent["reader"],{pattern:RegExp;href:string;label:string}>={
  INVOICE:{pattern:/\.(pdf|png|jpe?g|webp)$/i,href:"/faturas",label:"Faturas"},
  STATEMENT:{pattern:/\.(pdf|png|jpe?g|webp)$/i,href:"/extratos",label:"Extratos"},
  ACQUIRER:{pattern:/\.(xlsx?|csv)$/i,href:"/adquirentes",label:"Adquirentes"},
  PURCHASE:{pattern:/\.xml$/i,href:"/notas-fiscais",label:"Notas de compra"}};
 const spec=specs[reader];return spec&&spec.pattern.test(fileName)?{reader,href:spec.href,label:spec.label}:null;
}
