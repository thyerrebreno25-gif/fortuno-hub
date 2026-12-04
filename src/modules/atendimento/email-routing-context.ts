import { domainIsShared, platformSenderDomains } from "./routing/triage-policy";
export type EmailRoutingContext = {
    senderEmail: string;
    recipientEmails: string[];
};
export const extractEmailAddresses = (value: string) => [...value.matchAll(/[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)].map(m => m[0].toLowerCase());
export const isRelaySender = (email: string) => domainIsShared(email.toLowerCase().split("@")[1] || "", platformSenderDomains);
export function routingFromHeaders(headers: {
    name: string;
    value: string;
}[], senderEmail: string, recipients: string[]): EmailRoutingContext {
    const get = (name: string) => headers.filter(h => h.name.toLowerCase() === name.toLowerCase()).flatMap(h => extractEmailAddresses(h.value));
    const original = get("X-Original-Sender").filter(e => !isRelaySender(e));
    const reply = get("Reply-To").filter(e => !isRelaySender(e));
    const sender = isRelaySender(senderEmail) ? original[0] || (reply.length === 1 ? reply[0] : senderEmail) : senderEmail;
    return { senderEmail: sender.toLowerCase(), recipientEmails: [...new Set([...recipients, ...get("X-Original-To"), ...get("X-Forwarded-To"), ...get("Delivered-To"), ...get("Envelope-To")])] };
}
export function routingFromStoredMessage(message: {
    fromEmail: string;
    toEmails: string[];
    ccEmails: string[];
    providerMetadata?: unknown;
}): EmailRoutingContext {
    const value = message.providerMetadata;
    const candidate = value && typeof value === "object" && !Array.isArray(value) && "emailRouting" in value ? value.emailRouting : null;
    const stored = candidate && typeof candidate === "object" && !Array.isArray(candidate) ? candidate as Record<string, unknown> : {};
    return { senderEmail: typeof stored.senderEmail === "string" && extractEmailAddresses(stored.senderEmail)[0] === stored.senderEmail ? stored.senderEmail : message.fromEmail, recipientEmails: [...new Set([...message.toEmails, ...message.ccEmails, ...(Array.isArray(stored.recipientEmails) ? stored.recipientEmails.filter((e): e is string => typeof e === "string" && extractEmailAddresses(e)[0] === e) : [])])] };
}
