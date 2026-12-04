// Serialize this tab's read/unread writes per e-mail. A slow acknowledgement must
// finish before a later explicit mark-as-unread request is sent.
export function createEmailReadQueue() {
    const pending = new Map<string, Promise<unknown>>();
    return function enqueue<T>(ticketId: string, action: () => Promise<T>): Promise<T> {
        const previous = pending.get(ticketId) || Promise.resolve();
        const result = previous.catch(() => undefined).then(action);
        pending.set(ticketId, result);
        void result.finally(() => {
            if (pending.get(ticketId) === result) pending.delete(ticketId);
        }).catch(() => undefined);
        return result;
    };
}
