import {z} from "zod";
import {operationDayRange} from "./activity-deadline";
const ids=z.array(z.string().min(1).max(100)).min(1).max(1500).refine(items=>new Set(items).size===items.length,"Selecione atividades sem repetições.");
const reviewed=z.array(z.object({id:z.string().min(1).max(100),updatedAt:z.string().datetime()})).min(1).max(1500).refine(items=>new Set(items.map(item=>item.id)).size===items.length);
export const activityTransferDay=z.string().refine(day=>{try{operationDayRange(day);return true;}catch{return false;}},"Selecione uma data válida.");
export const transferActivityInput=z.discriminatedUnion("action",[
 z.object({action:z.literal("preview"),activityIds:ids}),
 z.object({action:z.literal("confirm"),responsibleId:z.string().min(1).max(100),reason:z.string().trim().max(1000).default(""),activities:z.array(z.object({id:z.string().min(1).max(100),updatedAt:z.string().datetime()})).min(1).max(1500).refine(items=>new Set(items.map(item=>item.id)).size===items.length)}),
 z.object({action:z.literal("reschedule"),day:activityTransferDay,reason:z.string().trim().max(1000).default(""),activities:reviewed}).strict(),
]);
export type ActivityTransfer=Extract<z.infer<typeof transferActivityInput>,{action:"confirm"}>;
export type ActivityReschedule=Extract<z.infer<typeof transferActivityInput>,{action:"reschedule"}>;
export const transferableStatuses=["OPEN","IN_PROGRESS","PAUSED","BLOCKED"] as const;
