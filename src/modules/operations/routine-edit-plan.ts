import {nextBusinessRoutine,previousBusinessRoutine,routineOccurrenceDay} from "./routine-calendar";
import { matchesRecurrence } from "./recurrence-matcher";
import {AUTOMATIC_POLICIES} from "./automatic-routines";
import {paymentWindowOccurrence} from "./payment-windows";
import type { RoutineEdit } from "./edit-model";
export const ROUTINE_EDIT_REMOVAL = "Programação da rotina alterada";
export {untouchedRoutineActivity} from "./activity-untouched";
export function routineDates(input: RoutineEdit, from: string, to: string, holidays: Set<string>) {
  const result = new Map<string, Date>(), dayKey = (date: Date) => date.toISOString().slice(0, 10);
  const first=new Date(from+"T12:00:00Z");if(nextBusinessRoutine(input.recurrenceType,input.recurrenceData))first.setUTCDate(first.getUTCDate()-370);
  const last=new Date(to+"T12:00Z");if(previousBusinessRoutine(input.recurrenceType,input.recurrenceData))last.setUTCDate(last.getUTCDate()+370);
  for (const date = first; dayKey(date) <= dayKey(last); date.setUTCDate(date.getUTCDate() + 1)) {
    if (!matchesRecurrence(input.recurrenceType, input.recurrenceData, date)) continue;
    const key = input.recurrenceData.standardPolicy===AUTOMATIC_POLICIES.receiptPosting?paymentWindowOccurrence(dayKey(date),input.recurrenceData.paymentWindows||[],holidays):routineOccurrenceDay(input.recurrenceType,input.recurrenceData,dayKey(date),holidays);
    if(!key)continue;
    if (key >= from && (previousBusinessRoutine(input.recurrenceType,input.recurrenceData)?key<=to:key >= input.recurrenceData.startDate)) result.set(key, new Date(key + "T" + input.recurrenceData.dueTime + ":00-03:00"));
  }
  return result;
}
