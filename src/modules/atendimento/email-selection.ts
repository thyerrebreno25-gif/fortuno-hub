export const EMAIL_DRAG_TYPE = "application/x-fortuno-email-ids";
export type MailboxAction = "archive" | "restore" | "trash" | "spam" | "client" | "sector";
export function draggedEmailIds(id: string, selected: readonly string[]) {
  return selected.includes(id) ? [...selected] : [id];
}
export function parseDraggedEmails(value: string): string[] | null {
  if (value.length > 22000) return null;
  try {
    const ids: unknown = JSON.parse(value);
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => typeof id !== "string" || !id || id.length > 200) || new Set(ids).size !== ids.length) return null;
    return ids as string[];
  } catch { return null; }
}
export function pruneEmailSelection(selected: string[], visible: ReadonlyArray<{id:string}>) {
  const ids = new Set(visible.map(ticket => ticket.id));
  const next = selected.filter(id => ids.has(id));
  return next.length === selected.length ? selected : next;
}
