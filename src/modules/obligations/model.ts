import {z} from 'zod';
import {nationalOperationHolidays,shiftCalendarDay} from '@/modules/operations/holiday-calendar';
export type ObligationRule={mode:'FIXED'|'PAYROLL'|'CUSTOM';day:number|null;adjust:'PREVIOUS'|'NEXT'|'NONE'};
export type ObligationTemplate={kind:string;title:string;category:'TAX'|'PAYROLL'|'BENEFIT';rule:ObligationRule;responsibleId:string|null;active:boolean;source:string};
export type ObligationDocument={id:string;name:string;mimeType:string;source:'UPLOAD'|'EMAIL'|'WHATSAPP';path?:string;attachmentId?:string;ticketId?:string;receivedAt:string;registeredBy:string};
export type ObligationRow={id:string;organizationId:string;clientId:string;month:string;kind:string;status:'PENDING'|'RECEIVED'|'COMPLETED'|'REVIEW'|'DISREGARDED';dueDate:string|null;responsibleId:string|null;documents:ObligationDocument[];reason:string;requestedBy:string|null;decidedBy:string|null;noticeId:string|null;revision:number;updatedAt:Date|string};
export const monthInput=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).refine(value=>Number(value.slice(0,4))>=2020&&Number(value.slice(0,4))<=2100);
export const OBLIGATION_START_MONTH='2027-01';
export const trackingMonthInput=monthInput.refine(value=>value>=OBLIGATION_START_MONTH,{message:'A contabilização deste módulo começa em janeiro de 2027.'});
export function obligationTrackingMonth(date=new Date()){const month=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(date).slice(0,7);return month<OBLIGATION_START_MONTH?OBLIGATION_START_MONTH:month;}
export const obligationDateInput=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const date=new Date(value+'T12:00Z');return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;});
export const templateInput=z.object({kind:z.string().min(1).max(80).regex(/^[A-Z0-9_-]+$/),title:z.string().trim().min(2).max(160),category:z.enum(['TAX','PAYROLL','BENEFIT']),rule:z.object({mode:z.enum(['FIXED','PAYROLL','CUSTOM']),day:z.number().int().min(1).max(31).nullable(),adjust:z.enum(['PREVIOUS','NEXT','NONE'])}),responsibleId:z.string().max(100).nullable(),active:z.boolean(),source:z.string().max(80).default('MANUAL')}).refine(value=>value.rule.mode!=='FIXED'||value.rule.day!==null,{message:'Informe o dia de vencimento.'});
export function obligationDue(month:string,rule:ObligationRule,holidays:readonly string[]=[]){
 monthInput.parse(month);const year=Number(month.slice(0,4)),closed=new Set([...nationalOperationHolidays(year).map(row=>row.date),...holidays]);
 if(rule.mode==='CUSTOM'||rule.mode==='FIXED'&&!rule.day)return null;
 const weekend=(day:string)=>[0,6].includes(new Date(day+'T12:00Z').getUTCDay());
 if(rule.mode==='PAYROLL'){let count=0;for(let n=1;n<=31;n++){const day=month+'-'+String(n).padStart(2,'0');if(new Date(day+'T12:00Z').getUTCDay()!==0&&!closed.has(day)&&++count===(rule.day||5))return day;}throw Error('Não foi possível calcular a folha.');}
 const last=new Date(Date.UTC(year,Number(month.slice(5)),0)).getUTCDate();let day=month+'-'+String(Math.min(rule.day!,last)).padStart(2,'0');
 for(let i=0;i<40&&(weekend(day)||closed.has(day))&&rule.adjust!=='NONE';i++)day=shiftCalendarDay(day,rule.adjust==='PREVIOUS'?-1:1);
 return day;
}
export function defaultObligations(regime:string,responsibleId:string|null):ObligationTemplate[]{
 const base:ObligationTemplate[]=[{kind:'FOLHA',title:'Folha de pagamento',category:'PAYROLL',rule:{mode:'PAYROLL',day:5,adjust:'NONE'},responsibleId,active:true,source:'PADRAO'},...(['VT','VA'] as const).map(kind=>({kind,title:kind==='VT'?'Vale-transporte':'Vale-alimentação',category:'BENEFIT' as const,rule:{mode:'PAYROLL' as const,day:5,adjust:'NONE' as const},responsibleId,active:true,source:'PADRAO'}))];
 if(normalizeTaxText(regime).includes('SIMPLES'))base.push({kind:'DAS',title:'DAS — Simples Nacional',category:'TAX',rule:{mode:'FIXED',day:20,adjust:'NEXT'},responsibleId,active:true,source:'NOTION'});
 return base;
}
export function normalizeTaxText(value:string){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();}
const taxKinds=['DAS','FGTS','INSS','IRRF','PIS','COFINS','IRPJ','CSLL','ISS','ICMS','DIFAL'] as const;
function taxMention(text:string,kind:string){
 // “das” is also a common preposition; do not create taxes from ordinary prose.
 if(kind==='DAS')return /^DAS(?:\s|$)/.test(text)||/\b(?:GUIA|IMPOSTO|TRIBUTO)\s+DAS\b|\bDAS\s*(?:[-–:/]|SIMPLES|\d)/.test(text);
 return new RegExp('\\b'+kind+'\\b').test(text);
}
export function identifyMonthlyTaxes(items:Array<{description:string;dueDate:string}>){
 const groups=new Map<string,{months:Set<string>;dates:string[]}>();
 for(const item of items){if(!obligationDateInput.safeParse(item.dueDate).success)continue;const text=normalizeTaxText(item.description);for(const kind of taxKinds)if(taxMention(text,kind)){const group=groups.get(kind)||{months:new Set<string>(),dates:[]};group.months.add(item.dueDate.slice(0,7));group.dates.push(item.dueDate);groups.set(kind,group);}}
 return [...groups].filter(([,group])=>{const months=[...group.months].sort();return months.some((value,i)=>i>0&&Number(value.slice(0,4))*12+Number(value.slice(5))-(Number(months[i-1].slice(0,4))*12+Number(months[i-1].slice(5)))===1);}).map(([kind,group])=>({kind,title:kind,months:[...group.months].sort(),rule:{mode:kind==='DAS'||kind==='FGTS'||kind==='INSS'?'FIXED':'CUSTOM',day:['DAS','FGTS','INSS'].includes(kind)?20:null,adjust:kind==='DAS'?'NEXT':['FGTS','INSS'].includes(kind)?'PREVIOUS':'NONE'} as ObligationRule}));
}
export const obligationStatusLabels={PENDING:'Pendente',RECEIVED:'Documento recebido',COMPLETED:'Concluída',REVIEW:'Aguardando aprovação',DISREGARDED:'Desconsiderada'};
