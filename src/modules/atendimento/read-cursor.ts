export type EmailReadCursor = {
    id: string;
    createdAt: Date | string;
};
export function newestInboundCursor(messages: (EmailReadCursor & {
    direction: string;
})[]): EmailReadCursor | null {
    return messages.filter(m => m.direction === "INBOUND").reduce<EmailReadCursor | null>((last, m) => !last || compareEmailCursors(m, last) > 0 ? { id: m.id, createdAt: m.createdAt } : last, null);
}
export function compareEmailCursors(a: EmailReadCursor, b: EmailReadCursor) {
    const delta = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    return delta || (a.id === b.id ? 0 : a.id > b.id ? 1 : -1);
}
export function emailIsUnread(latest: EmailReadCursor | null, read: EmailReadCursor | null) { return Boolean(latest && (!read || compareEmailCursors(latest, read) > 0)); }
