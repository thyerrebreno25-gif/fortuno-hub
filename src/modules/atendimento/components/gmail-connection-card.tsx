"use client";
import {FortunoLoading} from "@/components/ui/fortuno-loading";

import {ActionIcon,Alert,Badge,Button,Collapse,Group,Paper,Stack,Text,TextInput,ThemeIcon} from "@mantine/core";
import {
  IconBrandGoogle,
  IconCheck,
  IconChevronDown,
  IconExternalLink,
  IconPlugConnected,
  IconPlugOff,
  IconRefresh,
} from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";

type GmailStatus = {
  connected: boolean;
  scheduled?:boolean;
  receivingStartsAt?:string|null;
  recovering: boolean;
  historyCancelled: boolean;
  watchActive: boolean;
  canManage: boolean;
  connection?: { email: string; lastSyncAt?: string | null } | null;
  sync?: { lastError?: string | null } | null;
};

export function GmailConnectionCard() {
  const [data, setData] = useState<GmailStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [receivingStart,setReceivingStart]=useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/atendimento/gmail/status", {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Erro ao consultar Gmail.");
      }
      setData(payload);
      if (!payload.connected || payload.sync?.lastError) setExpanded(true);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Erro ao consultar Gmail.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function action(url: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(url, { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "A operação falhou.");
      if (payload.message) setNotice(payload.message);
      await load();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "A operação falhou.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function scheduleReceiving(){
    if(!receivingStart)return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/atendimento/gmail/receiving",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({startsAt:receivingStart+":00-03:00"})});
      const result=await response.json();if(!response.ok)throw Error(result.error||"Não foi possível programar o recebimento.");
      setNotice(result.message);await load();
    }catch(cause){setError(cause instanceof Error?cause.message:"Falha ao programar recebimento.");}
    finally{setBusy(false);}
  }

  if (loading) {
    return (
      <FortunoLoading variant="panel" label="Carregando"/>
    );
  }
  if (!data) return <Alert color="orange" title="Não foi possível verificar o Gmail">{error || "Tente novamente."}<Button variant="subtle" size="xs" onClick={() => void load()}>Consultar conexão</Button></Alert>;

  const watchActive = data.watchActive;

  return (
    <Stack gap="xs">
      {notice && <Alert color="teal" withCloseButton onClose={() => setNotice("")}>{notice}</Alert>}
      {data?.sync?.lastError && <Alert color="orange" title="Recebimento precisa de atenção">{data.sync.lastError}</Alert>}
      {error && (
        <Alert color="red" withCloseButton onClose={() => setError("")}>
          {error}
        </Alert>
      )}
      <Paper withBorder radius="lg" p="sm">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <ThemeIcon size={36} radius="xl" variant="light">
              <IconBrandGoogle size={19} />
            </ThemeIcon>
            <Stack gap={2}>
              <Group gap="xs">
                <Text fw={700} size="sm">Gmail</Text>
                {data.connected ? (
                  <Badge color="green" variant="light" leftSection={<IconCheck size={10} />}>
                    Conectado
                  </Badge>
                ) : (
                  <Badge color="gray" variant="light">Não conectado</Badge>
                )}
                {data.connected && <Badge color={data.scheduled?"orange":"blue"} variant="light">{data.scheduled?"Início programado":"Consulta automática · 1 min"}</Badge>}
              </Group>
              <Text size="xs" c="dimmed">
                {data.connected
                  ? data.connection?.email
                  : "Conecte a caixa que receberá os chamados."}
              </Text>
            </Stack>
          </Group>
          <ActionIcon
            variant="subtle"
            aria-label={expanded ? "Recolher conexão" : "Ver detalhes da conexão"}
            onClick={() => setExpanded((current) => !current)}
            style={{ transform: expanded ? "rotate(180deg)" : undefined, transition: "transform 160ms ease" }}
          >
            <IconChevronDown size={18} />
          </ActionIcon>
        </Group>

        <Collapse expanded={expanded}>
          <Stack gap="sm" pt="md">
            {data.receivingStartsAt&&<Alert color={data.scheduled?"orange":"teal"} title={data.scheduled?"Recebimento programado":"Recebimento de novos e-mails"}>Somente mensagens recebidas a partir de {new Date(data.receivingStartsAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} (Brasília).{data.scheduled?" As consultas ficam pausadas até esse horário.":""} Os e-mails já existentes foram mantidos.</Alert>}
            {data.recovering && <Stack gap="xs"><Text size="sm" c="blue">Recuperando os e-mails antigos dos últimos 30 dias. Os novos e-mails têm prioridade.</Text>{data.canManage && <Button size="xs" color="orange" variant="light" loading={busy} onClick={() => void action("/api/atendimento/gmail/history/cancel")}>Cancelar recuperação dos antigos</Button>}<Text size="xs" c="dimmed">Cancelar mantém os e-mails já importados e o recebimento de novas mensagens. A mensagem que já estiver sendo importada pode terminar.</Text></Stack>}
            {data.historyCancelled && !data.receivingStartsAt && <Text size="sm" c="dimmed">Recuperação do histórico cancelada. Novos e-mails continuam chegando normalmente.</Text>}
            {data.connection?.lastSyncAt && (
              <Text size="xs" c="dimmed">
                Última sincronização: {new Date(data.connection.lastSyncAt).toLocaleString("pt-BR")}
              </Text>
            )}
            {data.connected && (
              <Text size="xs" c="dimmed">
                {watchActive
                  ? "Notificações do Gmail ativas, com consulta de segurança em torno de 1 minuto."
                  : "A Caixa de entrada é consultada automaticamente em torno de 1 minuto, mesmo sem notificações do Google."}
              </Text>
            )}
            {data.canManage && data.sync?.lastError && <Button component="a" href="/api/atendimento/gmail/connect" size="xs">Reconectar Gmail</Button>}
            {data.canManage && data.connected&&<Stack gap="xs"><TextInput type="datetime-local" label="Iniciar recebimento de novos e-mails" description="Horário de Brasília. Importa somente mensagens desse horário em diante." value={receivingStart} onChange={event=>setReceivingStart(event.currentTarget.value)}/><Button size="xs" variant="light" disabled={!receivingStart} loading={busy} onClick={()=>void scheduleReceiving()}>Programar recebimento</Button></Stack>}
            {data.canManage && (
              <Group justify="flex-end">
                {data.connected && (
                  <Button
                    size="xs"
                    variant="light"
                    leftSection={<IconRefresh size={15} />}
                    loading={busy}
                    onClick={() => void action("/api/atendimento/gmail/sync?force=1")}
                  >
                    Consultar e-mails agora
                  </Button>
                )}
                {data.connected ? (
                  <Button
                    size="xs"
                    variant="light"
                    color="red"
                    leftSection={<IconPlugOff size={15} />}
                    loading={busy}
                    onClick={() =>
                      void action(
                        "/api/atendimento/gmail/disconnect",
                        "Desconectar esta conta Gmail do Fortuno Hub?",
                      )
                    }
                  >
                    Desconectar
                  </Button>
                ) : (
                  <Button
                    size="xs"
                    component="a"
                    href="/api/atendimento/gmail/connect"
                    leftSection={<IconPlugConnected size={15} />}
                    rightSection={<IconExternalLink size={13} />}
                  >
                    Conectar Gmail
                  </Button>
                )}
              </Group>
            )}
          </Stack>
        </Collapse>
      </Paper>
    </Stack>
  );
}
