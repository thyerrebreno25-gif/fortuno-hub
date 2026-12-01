"use client";

import { useState } from "react";
import { Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from "@mantine/core";

/** Keep draft edits local so typing never rebuilds the client/routine matrix. */
export function RoutineSectionDialog({ opened, onClose, onChanged }: {
  opened: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [steps, setSteps] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function close() {
    if (busy) return;
    setError("");
    onClose();
  }

  async function save() {
    if (busy || name.trim().length < 3) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/operations/processes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          department: "Rotinas configuradas",
          notifyClient: false,
          checklist: steps.split("\n").filter(step => step.trim()).map(title => ({ title, mandatory: true })),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível adicionar a seção.");
      await onChanged();
      onClose();
      setName("");
      setSteps("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível adicionar a seção.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal opened={opened} onClose={close} title="Adicionar seção" centered closeOnClickOutside={!busy} closeOnEscape={!busy} withCloseButton={!busy}>
    <Stack>
      <Text size="sm" c="dimmed">A nova seção aparece como coluna para todos os clientes. As rotinas serão criadas somente quando você configurar uma célula.</Text>
      {error && <Alert color="red">{error}</Alert>}
      <TextInput label="Nome da seção" required maxLength={120} value={name} onChange={event => setName(event.currentTarget.value)} disabled={busy}/>
      <Textarea label="Etapas da atividade (opcional)" description="Uma etapa por linha. Cada atividade gerada receberá este checklist." minRows={4} value={steps} onChange={event => setSteps(event.currentTarget.value)} disabled={busy}/>
      <Group justify="flex-end">
        <Button variant="default" disabled={busy} onClick={close}>Cancelar</Button>
        <Button loading={busy} disabled={name.trim().length < 3} onClick={() => void save()}>Adicionar seção</Button>
      </Group>
    </Stack>
  </Modal>;
}
