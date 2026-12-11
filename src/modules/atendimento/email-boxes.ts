import type {Prisma} from '@/generated/prisma/client';
export const emailBoxes=[{value:'ACCOUNTS_RECEIVABLE',label:'A receber'},{value:'ACCOUNTS_PAYABLE',label:'A pagar'},{value:'SUPERVISION',label:'Supervisão'}] as const;
export type EmailBox=typeof emailBoxes[number]['value'];
export function emailBox(area:string|null|undefined):EmailBox{return area==='ACCOUNTS_PAYABLE'||area==='ACCOUNTS_RECEIVABLE'?area:'SUPERVISION';}
export function emailBoxFilter(box:string):Prisma.ServiceTicketWhereInput{return box==='ACCOUNTS_PAYABLE'||box==='ACCOUNTS_RECEIVABLE'?{routingArea:box,status:{not:'RESOLVED'}}:{routingArea:{in:['GENERAL','UNKNOWN']}};}
export function emailBoxOwner(client:{payableResponsibleId:string|null;receivableResponsibleId:string|null;operationLeaderId:string|null;generalResponsibleId:string|null},area:string|null|undefined){
 return emailBox(area)==='ACCOUNTS_PAYABLE'?client.payableResponsibleId:emailBox(area)==='ACCOUNTS_RECEIVABLE'?client.receivableResponsibleId:client.operationLeaderId||client.generalResponsibleId;
}
