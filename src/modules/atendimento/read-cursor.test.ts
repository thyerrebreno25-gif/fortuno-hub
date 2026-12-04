import { expect, it } from "vitest";
import { newestInboundCursor, emailIsUnread, compareEmailCursors } from "./read-cursor";
const first = { id: "a", createdAt: "2026-12-04T12:00:00.000Z" };
it("unread becomes read only up to the acknowledged message", () => { expect(emailIsUnread(first, null)).toBe(true); expect(emailIsUnread(first, first)).toBe(false); expect(emailIsUnread({ ...first, id: "b" }, first)).toBe(true); });
it("new incoming email reappears as unread, regardless of old email date", () => { const newer = { ...first, id: "b", createdAt: "2026-12-04T13:00:00.000Z", receivedAt: "2026-10-01T12:00:00.000Z", direction: "INBOUND" }; expect(newestInboundCursor([{ ...first, direction: "INBOUND" }, newer, { id: "z", createdAt: "2026-12-04T14:00:00.000Z", direction: "OUTBOUND" }])).toEqual({ id: "b", createdAt: newer.createdAt }); expect(emailIsUnread(newer, first)).toBe(true); });
it("empty and internal-only conversations have no unread inbound message", () => { expect(newestInboundCursor([{ ...first, direction: "INTERNAL" }])).toBeNull(); expect(emailIsUnread(null, null)).toBe(false); });
it("late acknowledgement cannot supersede a newer cursor", () => { expect(compareEmailCursors(first, { ...first, id: "b" })).toBeLessThan(0); expect(compareEmailCursors({ id: "z", createdAt: "2026-12-03T00:00:00Z" }, first)).toBeLessThan(0); });
