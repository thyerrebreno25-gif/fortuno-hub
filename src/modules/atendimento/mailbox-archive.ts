export const MAILBOX_ARCHIVE = "MAILBOX_ARCHIVED";
export const MAILBOX_TRASH = "MAILBOX_TRASHED";
export const activeMailbox = { history: { none: { type: { in: [MAILBOX_ARCHIVE, MAILBOX_TRASH] } } } };
export const archivedMailbox = { history: { some: { type: MAILBOX_ARCHIVE }, none: { type: MAILBOX_TRASH } } };
export const trashedMailbox = { history: { some: { type: MAILBOX_TRASH } } };
