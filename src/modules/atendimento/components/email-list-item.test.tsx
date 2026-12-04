import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { EmailListItem, type EmailListTicket } from "./email-list-item";
const ticket: EmailListTicket = { id: "t", subject: "Documento recebido", senderEmail: "fornecedor@example.test", lastMessageAt: "2026-12-04T12:00:00Z", status: "IN_PROGRESS", isUnread: true };
it("distinguishes unread, read and selected without relying on color alone", () => { const unread = renderToStaticMarkup(<EmailListItem ticket={ticket} selected={false} onOpen={() => { }}/>); expect(unread).toContain('aria-label="Não lido: Documento recebido"'); expect(unread).toContain('data-unread="true"'); const read = renderToStaticMarkup(<EmailListItem ticket={{ ...ticket, isUnread: false }} selected onOpen={() => { }}/>); expect(read).toContain('aria-label="Lido: Documento recebido"'); expect(read).toContain('aria-pressed="true"'); expect(read).toContain('Visualizado por você'); expect(read).toContain('Em atendimento'); });
