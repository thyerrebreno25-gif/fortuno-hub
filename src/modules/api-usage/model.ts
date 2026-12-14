export const DEFAULT_AI_MODEL="gpt-6-luna";
export const AI_FEATURES={
 ASSISTANT:"Assistente · interpretação",ASSISTANT_FORMAT:"Assistente · apresentação",
 ASSISTANT_FILES:"Assistente · anexos",MEETING_SUMMARY:"Reuniões · relatórios",
 MEETING_TRANSCRIPTION:"Reuniões · transcrição",WHATSAPP_TRANSCRIPTION:"WhatsApp · transcrição",
 PROCESS_MAPPING:"Mapeamento operacional",CONNECTION_CHECK:"Verificação de conexão"
} as const;
export type AIFeature=keyof typeof AI_FEATURES;
export type AIUsageScope={organizationId:string;userId?:string;feature:AIFeature};
export type AIProviderPolicy={provider:"OPENAI";enabled:boolean;model:string;dailyRequestLimit:number;fallbackToInternal:boolean;automaticSwitch:boolean;revision:number};
export const DEFAULT_AI_POLICY:AIProviderPolicy={provider:"OPENAI",enabled:true,model:DEFAULT_AI_MODEL,dailyRequestLimit:50,fallbackToInternal:true,automaticSwitch:false,revision:0};
export const AI_PROVIDERS=[{id:"OPENAI",name:"OpenAI",implemented:true},{id:"GEMINI",name:"Google Gemini",implemented:false},{id:"ANTHROPIC",name:"Anthropic Claude",implemented:false}] as const;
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
export function estimatedTokenUSD(model:string|null,input:number|null,output:number|null,cached:number|null){
 if(model!=="gpt-6-luna"||input===null||output===null)return null;
 return ((Math.max(0,input-(cached||0))*.1)+(cached||0)*.01+output*.5)/1e6;
}
