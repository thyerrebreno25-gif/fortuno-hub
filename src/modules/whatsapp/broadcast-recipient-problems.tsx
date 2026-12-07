"use client";
import { Alert, Button, Group, Paper, ScrollArea, Stack, Text } from "@mantine/core";
import type { BroadcastRecipientIssue } from "./broadcast-recipient-validation";
export function BroadcastRecipientProblems({ issues, summary, onReview, onRemove, selectedClientIds }: {
  issues: BroadcastRecipientIssue[]; summary: string; onReview?: () => void;
  onRemove?: (clientId: string) => void; selectedClientIds?: string[];
}) {
  return <Alert color="orange" title="Revise os destinatários do agendamento">
    <Stack gap="sm">
      <Text size="sm">{summary}</Text>
      <ScrollArea.Autosize mah={300}><Stack gap="xs">{issues.map((issue, index) => <Paper key={index} withBorder p="sm" radius="md">
        <Stack gap={4}>{issue.recipients.map(recipient => <div key={recipient.clientId + ":" + recipient.ticketId}>
          <Group justify="space-between" wrap="nowrap"><Text fw={700} size="sm">{recipient.clientName || "Cliente selecionado"}</Text>{onRemove && <Button variant="subtle" color="orange" size="compact-xs" aria-label={"Remover " + (recipient.clientName || "cliente") + " da seleção"} disabled={Boolean(selectedClientIds && !selectedClientIds.includes(recipient.clientId))} onClick={() => onRemove(recipient.clientId)}>{selectedClientIds && !selectedClientIds.includes(recipient.clientId) ? "Removido" : "Remover"}</Button>}</Group>
          <Text size="xs" c="dimmed">{recipient.destinationName || "Contato/grupo selecionado indisponível"}</Text>
        </div>)}<Text size="sm" mt={4}>{issue.message}</Text><Text size="xs" c="dimmed">Como corrigir: {issue.action}</Text></Stack>
      </Paper>)}</Stack></ScrollArea.Autosize>
      <Text size="xs">Esta é a última conferência. Após corrigir a seleção, tente agendar novamente.</Text>
      {onReview && <Button variant="light" color="orange" size="xs" onClick={onReview}>Revisar destinatários</Button>}
    </Stack>
  </Alert>;
}
