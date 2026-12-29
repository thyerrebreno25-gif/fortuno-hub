export const CA_LIMITS={perSecond:10,perMinute:600,checkedAt:"2026-12-29",source:"https://developers.contaazul.com/changelog"} as const;
export const MCP_DOCS="https://developers.contaazul.com/guide_what_is_mcp";
export const CA_USAGE_FEATURES:Record<string,string>={AUDIT_MCP:"Auditoria com MCP",AUDIT_READ:"Leitura da auditoria",AUDIT_BALANCES:"Saldos da auditoria",CONNECTION_CHECK:"Conferência de conexão",MCP:"Outras consultas MCP",API_FINANCE:"Financeiro pela API",API_CATALOG:"Cadastros pela API",API_OTHER:"Outros processos pela API"};
export type McpClientPolicy={enabled:boolean;dailyLimit:number|null;planName:string|null;billingStatus:"UNKNOWN"|"INCLUDED"|"CUSTOM";billingNote:string|null;revision:number};
export const defaultMcpPolicy: McpClientPolicy={enabled:true,dailyLimit:null,planName:null,billingStatus:"UNKNOWN",billingNote:null,revision:0};
export function caUsageDay(now=new Date()){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);}
export function caUsageRange(day:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error("Data inválida.");const start=new Date(day+"T03:00:00Z");if(!Number.isFinite(+start)||start.toISOString().slice(0,10)!==day)throw Error("Data inválida.");return {start,end:new Date(+start+86400000)};}
export function caSafeOperation(transport:"MCP"|"API",operation:string){
 if(transport==="MCP")return /^[A-Za-z_][A-Za-z0-9_/:-]{0,130}$/.test(operation)?operation:"mcp/request";
 const path=operation.split("?")[0];return path.split("/").map(part=>/^[a-f0-9-]{20,}$/i.test(part)||/^\d+$/.test(part)?":id":part).join("/").replace(/[^A-Za-z0-9_/:.-]/g,"").slice(0,150);
}
export function caSafeHeaders(headers:Headers){const result:Record<string,string>={};for(const key of ["retry-after","x-ratelimit-limit","x-ratelimit-remaining","x-ratelimit-reset","x-ratelimit-limit-second","x-ratelimit-remaining-second","x-ratelimit-limit-minute","x-ratelimit-remaining-minute"]){const value=headers.get(key);if(value!==null&&/^[\w\s:.,/+\-]{1,100}$/.test(value))result[key]=value;}return result;}
export function caWindowHeadroom(second:number,minute:number){return {perSecond:Math.max(0,CA_LIMITS.perSecond-second),perMinute:Math.max(0,CA_LIMITS.perMinute-minute)};}
