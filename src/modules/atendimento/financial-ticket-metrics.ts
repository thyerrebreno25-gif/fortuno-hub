import {prisma} from '@/lib/prisma';
import {emailChannel} from './email-channel';
import {activeMailbox} from './mailbox-archive';
export type FinancialTicketCount={open:number;received:number;resolved:number};
export type FinancialTicketSummary=FinancialTicketCount&{unassigned:number;byPerson:Array<FinancialTicketCount&{userId:string|null}>};
export async function financialTicketMetrics(organizationId:string,start:Date,end:Date,userIds?:string[]):Promise<FinancialTicketSummary>{
 const base={organizationId,...emailChannel,mergedIntoId:null,clientId:{not:null},routingArea:{in:['ACCOUNTS_RECEIVABLE','ACCOUNTS_PAYABLE'] as ('ACCOUNTS_RECEIVABLE'|'ACCOUNTS_PAYABLE')[]},isSpam:false,status:{not:'SPAM' as const},...(userIds?{assignedToId:{in:userIds}}:{}),history:{none:{type:'MAILBOX_TRASHED'}}};
 const [open,received,resolved]=await Promise.all([
 prisma.serviceTicket.groupBy({by:['assignedToId'],where:{...base,AND:[activeMailbox],status:{notIn:['SPAM','RESOLVED']}},_count:{_all:true}}),
 prisma.serviceTicket.groupBy({by:['assignedToId'],where:{...base,receivedAt:{gte:start,lt:end}},_count:{_all:true}}),
 prisma.serviceTicket.groupBy({by:['assignedToId'],where:{...base,OR:[{resolvedAt:{gte:start,lt:end}},{history:{some:{type:'STATUS_CHANGED',createdAt:{gte:start,lt:end},metadata:{path:['status'],equals:'RESOLVED'}}}}]},_count:{_all:true}}),
 ]);
 const people=new Map<string|null,FinancialTicketCount&{userId:string|null}>();
 for(const [key,groups] of [['open',open],['received',received],['resolved',resolved]] as const)for(const group of groups){const person=people.get(group.assignedToId)||{userId:group.assignedToId,open:0,received:0,resolved:0};person[key]+=group._count._all;people.set(person.userId,person);}
 const rows=[...people.values()];return {open:rows.reduce((n,r)=>n+r.open,0),received:rows.reduce((n,r)=>n+r.received,0),resolved:rows.reduce((n,r)=>n+r.resolved,0),unassigned:people.get(null)?.open||0,byPerson:rows};
}
