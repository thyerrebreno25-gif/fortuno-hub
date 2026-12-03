import {operationTimerSeconds, type OperationTimerSnapshot} from "./timer-client";
type Entry = {id: string; userId: string; startedAt: string; endedAt: string | null; seconds: number};
type Activity = {id: string; title: string; status: string; client: {name: string}; timeEntries: Entry[]};
export function previewActivityTimer<T extends Activity>(activity: T, userId: string, action: "start" | "stop", now: string): T {
  const current = activity.timeEntries.find(entry => entry.userId === userId && !entry.endedAt);
  const timeEntries = action === "start"
    ? current ? activity.timeEntries : [...activity.timeEntries, {id: `pending-${activity.id}`, userId, startedAt: now, endedAt: null, seconds: 0}]
    : activity.timeEntries.map(entry => entry === current ? {...entry, endedAt: now, seconds: Math.max(0, Math.floor((Date.parse(now) - Date.parse(entry.startedAt)) / 1000))} : entry);
  return {...activity, timeEntries, status: action === "start" ? "IN_PROGRESS" : timeEntries.some(entry => !entry.endedAt) ? activity.status : "PAUSED"};
}
export function confirmActivityTimer<T extends Activity>(activity: T, userId: string, entry: Entry | null): T {
  if(!entry)return activity;
  return {...activity,timeEntries:[...activity.timeEntries.filter(row=>row.id!==entry.id&&(row.userId!==userId||row.endedAt)),{...entry,userId}]};
}
export function activityTimerSnapshot(activity: Activity, userId: string): OperationTimerSnapshot {
  const entries = activity.timeEntries.filter(entry => entry.userId === userId), current = entries.find(entry => !entry.endedAt);
  return {activityId: activity.id, title: activity.title, clientName: activity.client.name, status: activity.status, running: Boolean(current), startedAt: current?.startedAt || null, seconds: entries.reduce((sum, entry) => sum + (entry.endedAt ? entry.seconds : 0), 0), canPause: true, canResume: true, canComplete: true};
}
export function previewTimerSnapshot(timer: OperationTimerSnapshot, action: "start" | "stop", now: number): OperationTimerSnapshot {
  return {...timer, status: action === "start" ? "IN_PROGRESS" : "PAUSED", running: action === "start", seconds: operationTimerSeconds(timer, now), startedAt: action === "start" ? new Date(now).toISOString() : null};
}
