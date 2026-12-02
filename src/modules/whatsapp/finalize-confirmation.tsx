"use client";

import {Button, Group, Modal, Stack, Text} from "@mantine/core";
import {IconCheck} from "@tabler/icons-react";
import {useState} from "react";

export function WhatsAppFinalizeConfirmation({name, saving, onConfirm}: {
  name: string;
  saving: boolean;
  onConfirm: () => Promise<boolean>;
}) {
  const [opened, setOpened] = useState(false);
  const close = () => { if (!saving) setOpened(false); };

  return <>
    <Button size="xs" color="green" leftSection={<IconCheck size={15}/>} loading={saving} onClick={() => setOpened(true)}>Finalizar</Button>
    <Modal opened={opened} onClose={close} title="Finalizar chamado?" size="sm" centered closeOnClickOutside={!saving} closeOnEscape={!saving} withCloseButton={!saving}>
      <Stack gap="md">
        <Text>Tem certeza de que deseja finalizar o chamado de <Text span fw={700}>{name}</Text>?</Text>
        <Text size="sm" c="dimmed">A conversa ficará disponível em Finalizadas.</Text>
        <Group justify="flex-end">
          <Button variant="default" data-autofocus disabled={saving} onClick={close}>Cancelar</Button>
          <Button color="green" loading={saving} onClick={async () => {
            if (!saving && await onConfirm()) setOpened(false);
          }}>Sim, finalizar</Button>
        </Group>
      </Stack>
    </Modal>
  </>;
}
