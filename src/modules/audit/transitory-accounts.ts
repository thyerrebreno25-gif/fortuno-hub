import type {AuditFindingDraft} from "./types";
export type AuditAccountBalance={id:string;name:string;type:string;date:string;balanceCents:number|null;method:string;reason?:string;reference?:"CURRENT"|"CLOSING";checkedAt?:string};
export const accountGroupLabels={CURRENT:"Contas correntes",ACQUIRER:"Adquirentes",CREDIT_CARD:"Cartões de crédito",TRANSITORY:"Contas transitórias",RESERVE:"Investimentos, poupança e caixa",OTHER:"Outras contas"};
const fold=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g," ").trim();
export function isTransitoryAccount(name:string,type:string){
 const kind=fold(type),text=fold(name);
 if(/CORRENTE|INVEST|APLICACAO|POUPAN|CAIXA|CAIXINHA|DINHEIRO/.test(kind)||/\bPOUPANCA\b|\bINVESTIMENTO\b|\bAPLICACAO\b/.test(text))return false;
 return /CARTAO( DE)? CREDITO|ADQUIREN|TRANSITOR|MEIOS?( DE)? RECEBIMENTO|CONTA DE RECEBIMENTO|RECEBA FACIL CARTAO|COBRANCAS CONTA AZUL/.test(kind+" "+text)||/\bCIELO\b|\bGETNET\b|\bPAGAR ?ME\b|\bIFOOD\b|\bSTONE\b|\bREDE\b|\bPAGSEGURO\b|\bSUMUP\b|\bSAFRAPAY\b|\bTON\b|\bPAGBANK\b|\bMERCADO PAGO\b/.test(text);
}
export function auditAccountGroup(account:Pick<AuditAccountBalance,"name"|"type">):keyof typeof accountGroupLabels{
 const kind=fold(account.type),text=fold(account.name);
 if(/CORRENTE/.test(kind))return "CURRENT";
 if(/INVEST|APLICACAO|POUPAN|CAIXA|DINHEIRO/.test(kind)||/\bINVESTIMENTO\b|\bAPLICACAO\b|\bPOUPANCA\b/.test(text))return "RESERVE";
 if(/CARTAO( DE)? CREDITO/.test(kind+" "+text))return "CREDIT_CARD";
 if(isTransitoryAccount(account.name,account.type))return /ADQUIREN|MEIOS RECEBIMENTO|RECEBA FACIL|CIELO|GETNET|PAGAR ?ME|STONE|PAGSEGURO|SUMUP|SAFRAPAY/.test(kind+" "+text)?"ACQUIRER":"TRANSITORY";
 return "OTHER";
}
export function transitoryBalanceFindings(accounts:AuditAccountBalance[]):AuditFindingDraft[]{
 return accounts.flatMap(account=>{
  if(!isTransitoryAccount(account.name,account.type))return [];
  if(account.balanceCents===0)return [];
  const unavailable=account.balanceCents===null;
  const current=account.method==="CURRENT"||account.reference==="CURRENT";
  return [{localId:"CA_TRANSITORY_"+account.id,ruleCode:unavailable?"CA_TRANSITORY_BALANCE_UNAVAILABLE":"CA_TRANSITORY_NONZERO",flow:"GENERAL" as const,severity:"WARNING" as const,title:unavailable?`Saldo indisponível: ${account.name}`:`Conferir saldo não zerado: ${account.name}`,description:unavailable?"O saldo não pôde ser confirmado. Confira o extrato da conta e registre a validação.":`A conta ${current?"apresenta":"encerrou"} saldo diferente de zero em ${account.date}. Pela premissa de zeramento para adquirentes, cartões e contas transitórias, confira repasses, tarifas e lançamentos pendentes. É um ponto de atenção, não um erro confirmado.${current?" Saldo atual registrado no CA; não representa o fechamento do período auditado.":""}`,subject:account.name,amount:unavailable?null:account.balanceCents!/100,evidence:[{label:"Conta financeira",value:account.name},{label:current?"Data da consulta":"Data do fechamento",value:account.date},{label:current?"Saldo atual no CA":"Saldo no fechamento",value:unavailable?"Indisponível":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(account.balanceCents!/100)},{label:"Método",value:account.method},...(account.reason?[{label:"Motivo",value:account.reason}]:[])]}];
 });
}
