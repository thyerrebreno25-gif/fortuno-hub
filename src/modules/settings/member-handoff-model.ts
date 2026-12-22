import {z} from "zod";
export const memberHandoffInput=z.object({replacementUserId:z.string().min(1).max(100),version:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export type MemberHandoffInput=z.infer<typeof memberHandoffInput>;
export type MemberHandoffCounts={activities:number;routines:number;clients:number;payable:number;receivable:number;general:number;runningTimers:number};
export type MemberHandoffPreview={source:{id:string;name:string;removed:boolean};version:string;counts:MemberHandoffCounts;clients:Array<{id:string;name:string;payable:boolean;receivable:boolean;general:boolean}>};
export type HandoffPerson={id:string;name:string;removed?:boolean;active?:boolean};
export const hasMemberWork=(counts:MemberHandoffCounts)=>counts.activities+counts.routines+counts.clients>0;
