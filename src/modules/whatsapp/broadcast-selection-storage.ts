import { z } from "zod";
import type { BroadcastSelection } from "./broadcast-model";
import { BROADCAST_RECIPIENT_LIMIT } from "./broadcast-policy";
const text = z.string().max(1000);
const schema = z.object({ version: z.literal(1), listId: z.uuid().nullable(), selections: z.array(z.object({
  id: z.string().min(1).max(100), name: text,
  destination: z.object({ id: z.string().min(1).max(100), senderName: text.nullable(), subject: text, senderEmail: z.string().min(1).max(300), status: z.string().max(50), lastMessageAt: z.string().datetime({offset:true}) }),
})).max(BROADCAST_RECIPIENT_LIMIT) }).refine(value => new Set(value.selections.map(row => row.id)).size === value.selections.length);
export function broadcastSelectionKey(scope: string) { return "fortuno-whatsapp-broadcast-selection:" + scope + ":v1"; }
export function encodeBroadcastSelection(listId: string | null, selections: BroadcastSelection[]) {
  return JSON.stringify({ version: 1, listId, selections: selections.map(row => ({ id: row.id, name: row.name.slice(0,250), destination: { id: row.destination.id, senderName: row.destination.senderName?.slice(0,250) ?? null, subject: row.destination.subject.slice(0,250), senderEmail: row.destination.senderEmail, status: row.destination.status, lastMessageAt: new Date(row.destination.lastMessageAt).toISOString() } })) });
}
export function decodeBroadcastSelection(raw: string | null): { listId: string | null; selections: BroadcastSelection[] } | null {
  if (!raw || raw.length > 2000000) return null;
  try { const result = schema.safeParse(JSON.parse(raw)); return result.success ? { listId: result.data.listId, selections: result.data.selections.map(row => ({ ...row, needsRefresh: true, destination: { ...row.destination, assignedTo: null } })) } : null; } catch { return null; }
}
