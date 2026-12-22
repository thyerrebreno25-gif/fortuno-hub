export const DEFAULT_AI_MODEL="gpt-6-luna";
export const AI_FEATURES={
 AUDIT_BATCH:"Auditoria · análise de carteira",
 AUDIT_PILOT:"Auditoria · piloto de leitura e análise",
 WHATSAPP_WRITING:"WhatsApp · revisão de escrita",EMAIL_WRITING:"E-mail · revisão de escrita",EMAIL_ROUTING:"E-mail · distribuição",MEETING_ORGANIZATION:"Reuniões · organização de transcrição",
 ASSISTANT:"Assistente · interpretação",ASSISTANT_FORMAT:"Assistente · apresentação",
 ASSISTANT_FILES:"Assistente · anexos",MEETING_SUMMARY:"Reuniões · relatórios",
 MEETING_TRANSCRIPTION:"Reuniões · transcrição",WHATSAPP_TRANSCRIPTION:"WhatsApp · transcrição",
 CONTRACT_READING:"Contratos · leitura e organização",PROCESS_MAPPING:"Mapeamento operacional",CONNECTION_CHECK:"Verificação de conexão"
} as const;
export type AIFeature=keyof typeof AI_FEATURES;
export type AIUsageScope={organizationId:string;userId?:string;feature:AIFeature;provider?:"OPENAI"|"ANTHROPIC"};
export type AIProviderPolicy={selectedProvider?:"OPENAI"|"ANTHROPIC";provider:"OPENAI";enabled:boolean;model:string;dailyRequestLimit:number;fallbackToInternal:boolean;automaticSwitch:boolean;revision:number;disabledFeatures?:AIFeature[];complimentaryEnabled?:boolean;paidFallbackEnabled?:boolean;dailyPaidTextLimitUSD?:number|string;complimentaryModel?:string;modelAvailability?:string[];modelsCheckedAt?:string|null;offerConfirmedAt?:string|null};
export const DEFAULT_AI_POLICY:AIProviderPolicy={provider:"OPENAI",enabled:true,model:DEFAULT_AI_MODEL,dailyRequestLimit:50,fallbackToInternal:true,automaticSwitch:false,revision:0,complimentaryEnabled:false,paidFallbackEnabled:false,dailyPaidTextLimitUSD:0.25,disabledFeatures:[]};
export const AI_PROVIDERS=[{id:"OPENAI",name:"OpenAI",implemented:true},{id:"GEMINI",name:"Google Gemini",implemented:false},{id:"ANTHROPIC",name:"Anthropic Claude",implemented:true}] as const;
export function aiDayRange(day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error("Selecione uma data válida.");
 const start=new Date(day+"T00:00:00-03:00");
 if(!Number.isFinite(+start)||start.toISOString().slice(0,10)!==day)throw Error("Selecione uma data válida.");
 return {start,end:new Date(+start+86400000)};
}
export function aiDay(now=new Date()){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);}
export function safeRateLimits(headers:Headers){
 const names=["x-ratelimit-limit-requests","x-ratelimit-limit-tokens","x-ratelimit-remaining-requests","x-ratelimit-remaining-tokens","x-ratelimit-reset-requests","x-ratelimit-reset-tokens","retry-after"];
 return Object.fromEntries(names.flatMap(name=>{const value=headers.get(name);return value?[[name,value.slice(0,100)]]:[];}));
}
export function openAIUsage(body:unknown){
 const record=(value:unknown)=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
 const data=record(body),usage=record(data.usage),detail=record(usage.input_tokens_details);
 const count=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0?Math.floor(v):null;
 return {inputTokens:count(usage.input_tokens),outputTokens:count(usage.output_tokens),cachedInputTokens:count(detail.cached_tokens),audioSeconds:count(usage.seconds),model:typeof data.model==="string"?data.model.slice(0,120):null};
}
export const COMPLIMENTARY_MODEL="gpt-5.6-terra";
export const COMPLIMENTARY_QUOTAS={LARGE:2500000,SMALL:250000} as const;
export const QUOTA_MARGIN=1;
export const HUB_DAILY_TOKEN_LIMIT=0; // No additional Hub token ceiling; provider pools and explicit paid budget remain enforced.
export const AUDIT_ONLY_DISABLED_FEATURES=(Object.keys(AI_FEATURES) as AIFeature[]).filter(f=>!["AUDIT_BATCH","AUDIT_PILOT","CONNECTION_CHECK"].includes(f));
export function complimentaryDayRange(now=new Date()){const start=new Date(now.toISOString().slice(0,10)+"T00:00:00Z");return {start,end:new Date(+start+86400000)};}
export function estimatedTokenUSD(model:string|null,input:number|null,output:number|null,cached:number|null){
 const rates=model?.startsWith("gpt-5.6-terra")?[2,.2,12]:model?.startsWith("gpt-5.6-luna")?[.2,.02,1.2]:model?.startsWith("gpt-5.4-mini")?[.75,.075,4.5]:model?.startsWith("gpt-6-luna")?[.1,.01,.5]:null;
 if(!rates||input===null||output===null)return null;
 const long=model?.startsWith("gpt-6-luna")&&input>272000;
 return ((Math.max(0,input-(cached||0))*rates[0]+(cached||0)*rates[1])*(long?2:1)+output*rates[2]*(long?1.5:1))/1e6;
}
export type AIRoute={model:string;billingRoute:"COMPLIMENTARY_ESTIMATE"|"PAID";group:"LARGE"|"SMALL"|null;reservedTokens:number;reservedUSD:number};
export function chooseAIRoute(policy:AIProviderPolicy,used:{LARGE:number;SMALL:number;paidUSD:number;totalTokens?:number},inputBound:number,outputBound:number):AIRoute{
 const reservedTokens=inputBound+outputBound;
 const usedTokens=used.totalTokens??used.LARGE+used.SMALL;
 if(!Number.isSafeInteger(reservedTokens)||reservedTokens<0||!Number.isFinite(usedTokens)||usedTokens<0)throw Error("Não foi possível reservar a cota de tokens com segurança.");
 if(policy.complimentaryEnabled){
  for(const [group,model] of [["LARGE",policy.complimentaryModel||""],["SMALL",DEFAULT_AI_MODEL]] as const){
   if(!model)continue;
   if(used[group]+reservedTokens<=COMPLIMENTARY_QUOTAS[group]*QUOTA_MARGIN)return {model,billingRoute:"COMPLIMENTARY_ESTIMATE",group,reservedTokens,reservedUSD:0};
  }
 }
 if(policy.paidFallbackEnabled){
  const limit=Number(policy.dailyPaidTextLimitUSD??0),cost=estimatedTokenUSD(DEFAULT_AI_MODEL,inputBound,outputBound,0);
  if(!Number.isFinite(limit)||limit<=0||cost===null||used.paidUSD+cost>limit)throw Error("O teto diário de créditos pagos não comporta esta chamada. A IA aguarda a renovação ou uma nova liberação em Configurações.");
  return {model:DEFAULT_AI_MODEL,billingRoute:"PAID",group:null,reservedTokens,reservedUSD:cost};
 }
 throw Error("A margem de tokens gratuitos do Hub não comporta esta chamada. O uso pago está bloqueado; as consultas internas continuam disponíveis.");
}

export function selectComplimentaryModel(ids:string[]){
 for(const family of ["gpt-5.6-terra","gpt-5.4-mini"]){
  if(ids.includes(family))return family;
  const snapshot=ids.filter(id=>id.startsWith(family+"-")&&/\d{4}-\d{2}-\d{2}$/.test(id)).sort().at(-1);
  if(snapshot)return snapshot;
 }
 return "";
}
