"use client";
import { memo, type DragEvent } from "react";
import { IconArchive, IconCircleCheck,IconMail } from "@tabler/icons-react";
import styles from "@/app/(platform)/atendimento/atendimento.module.css";
export type EmailListTicket = {
    id: string;
    subject: string;
    senderName?: string | null;
    senderEmail: string;
    lastMessageAt: string;
    snippet?: string | null;
    client?: {
        name: string;
    } | null;
    status: string;
    isUnread: boolean;
    assignedTo?: { id: string } | null;
};
const statuses: Record<string, string> = { NEW: "Novo", IN_PROGRESS: "Em atendimento", WAITING_CUSTOMER: "Aguardando cliente", WAITING_INTERNAL: "Aguardando interno", RESOLVED: "Resolvido", SPAM: "Spam" };
export const EmailListItem = memo(function EmailListItem({ ticket, selected, onOpen, expanded = false, checked = false, onToggle, selectionDisabled = false, onDragStart, onArchive,onMarkUnread,unreadDisabled=false }: {
    ticket: EmailListTicket;
    selected: boolean;
    onOpen: (id: string) => void;
    expanded?: boolean;
    checked?: boolean;
    onToggle?: (id:string,checked:boolean)=>void;
    selectionDisabled?: boolean;
    onDragStart?: (event:DragEvent<HTMLDivElement>,id:string)=>void;
    onArchive?: (id:string)=>void;
    onMarkUnread?:(id:string)=>void;
    unreadDisabled?:boolean;
}) {
    return <div className={styles.mailRowShell} data-selectable={Boolean(onToggle)} data-archivable={Boolean(onArchive)} data-checked={checked} data-unread-action={Boolean(onMarkUnread)} draggable={Boolean(onDragStart)&&!selectionDisabled} onDragStart={event=>onDragStart?.(event,ticket.id)}>
    {onToggle&&<label className={styles.mailSelection}><input type="checkbox" checked={checked} disabled={selectionDisabled} aria-label={"Selecionar e-mail: "+ticket.subject} onChange={event=>onToggle(ticket.id,event.currentTarget.checked)}/></label>}
    <button type="button" aria-pressed={selected} aria-label={(ticket.isUnread ? "Não lido: " : "Lido: ") + ticket.subject} className={[styles.mailRow, expanded ? styles.mailRowExpanded : "", ticket.isUnread ? styles.mailRowUnread : styles.mailRowRead, selected ? styles.mailRowSelected : ""].join(" ")} onClick={() => onOpen(ticket.id)}>
 <span className={styles.mailRowTop}><span className={styles.sender}>{ticket.senderName || ticket.senderEmail}</span><time dateTime={ticket.lastMessageAt}>{new Date(ticket.lastMessageAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</time></span>
 <span className={styles.mailRowContent}><span className={styles.mailRowSubject} title={ticket.subject}>{ticket.subject}</span><span className={styles.mailRowSnippet}>{ticket.snippet || ticket.senderEmail}</span></span>
 <span className={styles.mailRowBottom}><span className={styles.mailRowClient}>{ticket.client?.name || "Cliente não identificado"}</span><span className={styles.readState} data-unread={ticket.isUnread} title={ticket.isUnread ? "Ainda não visualizado por você" : "Visualizado por você"}>{ticket.isUnread ? "Não lido" : <><IconCircleCheck size={12} aria-hidden="true"/> Lido</>}</span><span className={styles.statusDot} data-status={ticket.status} title={statuses[ticket.status] || ticket.status} aria-label={statuses[ticket.status] || ticket.status}/></span>
 </button>
 {onArchive&&<button type="button" className={styles.mailQuickArchive} aria-label={"Arquivar e-mail: "+ticket.subject} title="Arquivar sem abrir" disabled={selectionDisabled} draggable={false} onClick={event=>{event.stopPropagation();onArchive(ticket.id);}}><IconArchive size={18} aria-hidden="true"/></button>}
 {onMarkUnread&&<button type="button" className={styles.mailQuickArchive} aria-label={"Marcar como não lido: "+ticket.subject} title="Marcar como não lido sem abrir" disabled={unreadDisabled} onClick={event=>{event.stopPropagation();onMarkUnread(ticket.id);}}><IconMail size={18} aria-hidden="true"/></button>}
 </div>;
});
