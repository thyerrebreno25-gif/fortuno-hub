type AttachmentAccess = {canSend: boolean; sendingText: boolean; sendingAttachments: boolean; reason?: string};
/** Preparing the next attachment is allowed while the preceding text is sending. */
export function attachmentSelectionProblem(access: AttachmentAccess): string | null {
  if (!access.canSend) return access.reason || "Assuma este chamado para enviar anexos.";
  if (access.sendingAttachments) return "Aguarde a conclusão do envio dos anexos atuais antes de adicionar outros.";
  return null;
}
export function canSubmitAttachments(access: AttachmentAccess) {
  return access.canSend && !access.sendingText && !access.sendingAttachments;
}
