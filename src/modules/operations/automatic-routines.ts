import type {RoutineEdit} from "./edit-model";
const normalize=(value:string)=>value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
export type AutomaticRoutine="accountingInfo"|"receiptPosting"|"acquirerImport";
export type PaymentWindow=NonNullable<RoutineEdit["recurrenceData"]["paymentWindows"]>[number];
export const AUTOMATIC_POLICIES={accountingInfo:"ACCOUNTING_DAY_10_V1",receiptPosting:"RECEIPT_PAYMENT_WINDOWS_V1",acquirerImport:"ACQUIRER_MONTHLY_HALVES_V1"} as const;
export function automaticRoutine(name:string):AutomaticRoutine|null{
 const n=normalize(name||"");
 if(/envi/.test(n)&&/info/.test(n)&&/contab/.test(n))return "accountingInfo";
 if(/lanc/.test(n)&&/recebimento/.test(n)&&!n.includes("rendimento"))return "receiptPosting";
 if(/import/.test(n)&&(/meio/.test(n)&&/receb/.test(n)||/adquirent/.test(n)))return "acquirerImport";
 return null;
}
export function paymentWindowSource(name:string){const n=normalize(name||"");return /agenda|janela/.test(n)&&/pag/.test(n);}
export function automaticSchedule(kind:AutomaticRoutine,anchor:string,windows:PaymentWindow[]=[],dueTime="18:00"):Pick<RoutineEdit,"recurrenceType"|"recurrenceData">{
 const linked=kind==="receiptPosting";
 return {recurrenceType:linked?"DAILY":"MONTHLY",recurrenceData:{startDate:linked?anchor:anchor.slice(0,7)+"-01",endDate:null,dueTime,interval:1,dailyMode:"BUSINESS_DAYS",weekdays:[1,2,3,4,5],monthDays:linked?[]:kind==="accountingInfo"?[10]:[1,16],holidayBehavior:linked?"PREVIOUS_BUSINESS_DAY":"NEXT_BUSINESS_DAY",standardPolicy:AUTOMATIC_POLICIES[kind],...(linked?{paymentWindows:windows}:{})}};
}
export function automaticDescription(kind:AutomaticRoutine){return kind==="accountingInfo"?"Mensal · dia 10 · responsável padrão do envio de relatório":kind==="acquirerImport"?"Quinzenal · dias 1 e 16 · responsável padrão da conciliação de recebimentos":"Dias das agendas de pagamento do cliente · responsável padrão da conciliação de recebimentos";}

/** An explicit calendar belongs only to this receipt routine, not the client's payment agendas. */
export function independentReceiptSchedule(schedule:Pick<RoutineEdit,"recurrenceType"|"recurrenceData">):Pick<RoutineEdit,"recurrenceType"|"recurrenceData">{
 const d=schedule.recurrenceData;
 return {recurrenceType:schedule.recurrenceType,recurrenceData:{startDate:d.startDate,endDate:d.endDate,dueTime:d.dueTime,interval:d.interval,dailyMode:d.dailyMode,weekdays:d.weekdays,monthDays:d.monthDays,holidayBehavior:d.holidayBehavior,receiptCalendarMode:"INDEPENDENT"}};
}
