import { findAssistantArea, type HubArea } from "./capabilities";
import { internalPeriod, internalText, planInternalRequest, type InternalPlan, type InternalPeriod } from "./internal-plan";
export type AssistantPlan={kind:"CLARIFY_PERIOD"}|InternalPlan|{kind:"HUB";area:HubArea;period?:InternalPeriod}|{kind:"POSITION";metric:"BALANCE"|"OPEN_RECEIVABLES"|"OPEN_PAYABLES"|"OVERDUE_RECEIVABLES";period?:InternalPeriod};
export function planAssistantRequest(prompt:string,now=new Date()):AssistantPlan{
 const text=internalText(prompt), original=planInternalRequest(prompt,now);
 if(["GREETING","LEARNING","WORKFLOW","NOTION","CATALOG","SEARCH"].includes(original.kind))return original;
 if(/\b(?:notion|acessos|logins|credenciais|regime tributario)\b/.test(text)&&!/\bcomo\b/.test(text))return {kind:"NOTION",query:prompt};
 if(original.kind==="HELP")return original;
 const namedPeriod=/\b(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b|\b20\d{2}-\d{2}-\d{2}\b|\b\d{2}\/\d{2}\/20\d{2}\b/.test(text);
 if(namedPeriod&&!internalPeriod(prompt,now))return {kind:"CLARIFY_PERIOD"};
 if(/\b(?:responsavel|responsaveis|squad|supervisor|cadastro)\b/.test(text)&&! /\b(?:tarefa|atividade|etapa|onboarding|offboarding|email|e-mail|whatsapp)\b/.test(text))return {kind:"OVERVIEW"};
 const area=findAssistantArea(prompt);
 if(!/\b(?:email|e-mail|whats|whatsapp|onboarding|offboarding|impostos|folha|beneficios)\b/.test(text)){
  if(/\b(?:inadimplencia|inadimplente|vencidos a receber|recebimentos atrasados)\b/.test(text))return {kind:"POSITION",metric:"OVERDUE_RECEIVABLES",period:internalPeriod(prompt,now)};
  if(/\bsaldos?\b/.test(text))return {kind:"POSITION",metric:"BALANCE",period:internalPeriod(prompt,now)};
  if(/\bcontas? a pagar\b|\b(?:quanto|valor|total).*\ba pagar\b/.test(text))return {kind:"POSITION",metric:"OPEN_PAYABLES",period:internalPeriod(prompt,now)};
  if(/\b(?:em aberto|a receber|recebiveis)\b/.test(text)&&!area)return {kind:"POSITION",metric:"OPEN_RECEIVABLES",period:internalPeriod(prompt,now)};
 }
 if((/\brelatorio (?:do|deste|desse) cliente\b/.test(text)&&!/\b(?:enviado|disparo|envio|entrega)\b/.test(text))||/\b(?:audite|auditar|financeir[oa]|relatorio financeiro)\b/.test(text))return {kind:"REPORT",period:internalPeriod(prompt,now)};
 if(/\b(?:resuma|resumo|situacao operacional)\b/.test(text)&&!area)return {kind:"OVERVIEW"};
 if(area?.live)return {kind:"HUB",area:area.live,period:internalPeriod(prompt,now)};
 if(/\b(?:responsavel|responsaveis|cadastro|squad|supervisor)\b/.test(text))return {kind:"OVERVIEW"};
 return original;
}
