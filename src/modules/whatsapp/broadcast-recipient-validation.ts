import { batchAddress } from "./batch-recipients";
export type BroadcastRecipientRef = { clientId: string; ticketId: string; clientName?: string; destinationName?: string };
export type BroadcastRecipientIssue = {
  code: "UNAVAILABLE" | "MERGED" | "SPAM" | "CLIENT_CHANGED" | "CLIENT_UNLINKED" | "CLIENT_INACTIVE" | "INVALID_ADDRESS" | "DUPLICATE_DESTINATION";
  message: string;
  action: string;
  recipients: BroadcastRecipientRef[];
};
type Candidate = {
  id: string; clientId: string | null; senderEmail: string; senderName: string | null; subject: string;
  mergedIntoId: string | null; isSpam: boolean; status: string;
  client: { name: string; active: boolean } | null;
};
export function validateBroadcastRecipients(rows: Array<{ clientId: string; ticketId: string }>, tickets: Candidate[]) {
  const byId = new Map(tickets.map(ticket => [ticket.id, ticket]));
  const issues: BroadcastRecipientIssue[] = [];
  const targets: Array<{ clientId: string; ticketId: string; address: string }> = [];
  const addresses = new Map<string, BroadcastRecipientRef[]>();
  for (const row of rows) {
    const ticket = byId.get(row.ticketId);
    const ref: BroadcastRecipientRef = { ...row, ...(ticket ? {
      destinationName: ticket.senderName || ticket.subject,
      ...(ticket.clientId === row.clientId && ticket.client ? { clientName: ticket.client.name } : {}),
    } : {}) };
    const reject = (code: BroadcastRecipientIssue["code"], message: string, action: string) => issues.push({ code, message, action, recipients: [ref] });
    if (!ticket) { reject("UNAVAILABLE", "O contato/grupo selecionado não está disponível na conexão atual do WhatsApp.", "Atualize a seleção e escolha um contato ou grupo disponível para este cliente."); continue; }
    if (ticket.mergedIntoId) { reject("MERGED", "A conversa selecionada foi unificada com outra conversa.", "Volte à seleção e escolha a conversa atualizada deste cliente."); continue; }
    if (ticket.isSpam || ticket.status === "SPAM") { reject("SPAM", "A conversa selecionada está marcada como spam.", "Confira a classificação na Central WhatsApp ou escolha outro contato/grupo para este cliente."); continue; }
    if (!ticket.clientId || !ticket.client) { reject("CLIENT_UNLINKED", "O contato/grupo não está mais vinculado a um cliente.", "Confira o vínculo na Central WhatsApp e atualize a seleção."); continue; }
    if (ticket.clientId !== row.clientId) { reject("CLIENT_CHANGED", "O contato/grupo agora está vinculado a outro cliente: " + ticket.client.name + ".", "Escolha novamente o destino do cliente pretendido. O envio não será redirecionado automaticamente."); continue; }
    if (!ticket.client.active) { reject("CLIENT_INACTIVE", "O cliente está inativo no cadastro.", "Confira o cadastro do cliente ou remova-o desta transmissão."); continue; }
    const address = batchAddress(ticket.senderEmail);
    if (address === "wa-contact:" || address === "wa-group:") { reject("INVALID_ADDRESS", "O contato/grupo está sem um número ou identificador válido para envio.", "Atualize o contato/grupo na Central WhatsApp e selecione-o novamente."); continue; }
    targets.push({ ...row, address });
    const group = addresses.get(address) || []; group.push(ref); addresses.set(address, group);
  }
  for (const recipients of addresses.values()) if (recipients.length > 1) issues.push({
    code: "DUPLICATE_DESTINATION", recipients,
    message: "O mesmo contato/grupo foi escolhido para " + recipients.length + " clientes desta transmissão.",
    action: "Mantenha esse destino em apenas um cliente ou escolha outro contato/grupo para os demais.",
  });
  return { targets, issues };
}
