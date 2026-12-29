"use client";
import {MemberHandoffDialog,type MemberHandoffTarget} from "@/modules/settings/member-handoff-dialog";
import {ContaAzulMcpUsagePanel} from "@/modules/conta-azul/usage-panel";
import {ApiUsagePanel} from "@/modules/api-usage/panel";
import {ConnectionsPanel} from "@/modules/integrations/connections-panel";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
/* eslint-disable react-hooks/set-state-in-effect */

import { FilterPanel } from "@/components/filter-panel";

import {ProfilePhotoEditor} from "@/modules/profile/photo-editor";
import { useCallback, useEffect, useMemo, useState } from "react";
import {ActionIcon,Alert,Avatar,Badge,Button,Group,Modal,Paper,ScrollArea,Select,SimpleGrid,Stack,Switch,Table,Tabs,Text,TextInput,Title} from "@mantine/core";
import {
  IconActivity,
  IconBuilding,
  IconCheck,
  IconEdit,
  IconKey,
  IconMailForward,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShieldCheck,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { createClient as createSupabaseClient } from "@/lib/supabase/client";
import { PermissionsManager } from "@/components/permissions/permissions-manager";

type UserRole = "MASTER" | "ADMIN" | "MANAGER" | "OPERATOR" | "CLIENT";

type SettingsData = {
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    canAdminister: boolean;
  };
  organization: {
    id: string;
    name: string;
    document: string | null;
    createdAt: string;
    updatedAt: string;
  };
  members: Array<{
    id: string;
    role: UserRole;
    isTeamLeader: boolean;
    teamLeaderId: string | null;
    teamLeader: { id: string; name: string } | null;
    teamMembersCount: number;
    createdAt: string;
    active:boolean;
    accessStatus: "PENDING" | "ACTIVATED" | "CONFIGURED" | "UNKNOWN";
    accessConfiguredAt: string | null;
    lastSignInAt: string | null;
    mfaConfigured: boolean;
    user: {
      id: string;
      name: string;
      email: string;
      updatedAt: string;
      avatar?:string|null;
    };
  }>;
  summary: {
    activeClients: number;
    imports: number;
    openTickets: number;
    activeOnboardings: number;
  };
  audit: Array<{
    id: string;
    action: string;
    entity: string;
    entityId: string | null;
    createdAt: string;
    user: {
      id: string;
      name: string;
      email: string;
    };
  }>;
  integrationStatus: {
    supabase: boolean;
    userInvites: boolean;
    database: boolean;
  };
};

const roleLabels: Record<UserRole, string> = {
  MASTER: "Master",
  ADMIN: "Administrador",
  MANAGER: "Gestor",
  OPERATOR: "Operador",
  CLIENT: "Cliente",
};

const roleColors: Record<UserRole, string> = {
  MASTER: "grape",
  ADMIN: "violet",
  MANAGER: "blue",
  OPERATOR: "green",
  CLIENT: "gray",
};

const accessStatusData = {
  PENDING: {
    label: "Convite pendente",
    detail: "Ainda não ativou o acesso",
    color: "orange",
  },
  ACTIVATED: {
    label: "Ativação iniciada",
    detail: "Falta configurar o autenticador",
    color: "blue",
  },
  CONFIGURED: {
    label: "Acesso completo",
    detail: "Conta e autenticador configurados",
    color: "green",
  },
  UNKNOWN: {
    label: "Status indisponível",
    detail: "Não foi possível consultar o Supabase",
    color: "gray",
  },
} as const;

const roleOptions = [
  { value: "ADMIN", label: "Administrador" },
  { value: "MANAGER", label: "Gestor" },
  { value: "OPERATOR", label: "Operador" },
  { value: "CLIENT", label: "Cliente" },
];



function formatDocument(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function ConfiguracoesPage() {
  const [settingsTab,setSettingsTab]=useState<string|null>("organization");
  useEffect(()=>{const tab=new URLSearchParams(window.location.search).get("tab");if(tab&&["organization","team","permissions","security","audit","apis","connections","mcp"].includes(tab))queueMicrotask(()=>setSettingsTab(tab));},[]);
  useEffect(()=>{const tab=new URLSearchParams(window.location.search).get("tab");if(tab==="connections"||tab==="apis"||tab==="team")setSettingsTab(tab);},[]);
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");

  const [organizationName, setOrganizationName] = useState("");
  const [document, setDocument] = useState("");
  const [userName, setUserName] = useState("");

  const [accessTarget,setAccessTarget]=useState<SettingsData["members"][number]|null>(null),[accessBusy,setAccessBusy]=useState(false),[accessError,setAccessError]=useState("");
  const [handoffTarget,setHandoffTarget]=useState<MemberHandoffTarget|null>(null);
  const [memberModal, setMemberModal] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<string | null>("OPERATOR");
  const [memberIsTeamLeader, setMemberIsTeamLeader] = useState(false);
  const [memberTeamLeaderId, setMemberTeamLeaderId] = useState<string | null>(null);

  const [passwordModal, setPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [resettingMfaId, setResettingMfaId] = useState<string | null>(null);
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(null);
  const [inviteToResend, setInviteToResend] = useState<
    SettingsData["members"][number] | null
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/settings", { cache: "no-store" });
      const payload = (await response.json()) as SettingsData & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || "Não foi possível carregar.");
      }

      setData(payload);
      setOrganizationName(payload.organization.name);
      setDocument(formatDocument(payload.organization.document || ""));
      setUserName(payload.currentUser.name);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível carregar as configurações.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredMembers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!data || !term) return data?.members ?? [];

    return data.members.filter(
      (item) =>
        item.user.name.toLowerCase().includes(term) ||
        item.user.email.toLowerCase().includes(term) ||
        roleLabels[item.role].toLowerCase().includes(term),
    );
  }, [data, search]);

  const teamLeaderOptions = useMemo(
    () =>
      (data?.members ?? [])
        .filter(
          (item) => item.isTeamLeader && item.id !== editingMemberId,
        )
        .map((item) => ({ value: item.id, label: item.user.name })),
    [data, editingMemberId],
  );

  async function saveOrganization() {
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationName,
          document,
          userName,
        }),
      });

      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || "Não foi possível salvar.");
      }

      setSuccess(payload.message || "Configurações salvas.");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Não foi possível salvar.",
      );
    } finally {
      setSaving(false);
    }
  }

  function openInvite() {
    setEditingMemberId(null);
    setMemberName("");
    setMemberEmail("");
    setMemberRole("OPERATOR");
    setMemberIsTeamLeader(false);
    setMemberTeamLeaderId(null);
    setMemberModal(true);
  }

  async function changeMemberAccess(){
    if(!accessTarget||accessBusy)return;setAccessBusy(true);setAccessError("");
    try{const response=await fetch(`/api/settings/members/${encodeURIComponent(accessTarget.id)}/status`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:accessTarget.active===false,expectedActive:accessTarget.active!==false})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Não foi possível atualizar o acesso.");setAccessTarget(null);await load();setSuccess(result.active?"Colaborador reativado. O acesso ao Hub está liberado.":"Colaborador inativado. O histórico foi preservado.");}catch(cause){setAccessError(cause instanceof Error?cause.message:"Não foi possível atualizar o acesso.");}finally{setAccessBusy(false);}
  }
  function openEdit(member: SettingsData["members"][number]) {
    setEditingMemberId(member.id);
    setMemberName(member.user.name);
    setMemberEmail(member.user.email);
    setMemberRole(member.role);
    setMemberIsTeamLeader(member.isTeamLeader);
    setMemberTeamLeaderId(member.teamLeaderId);
    setMemberModal(true);
  }

  async function saveMember() {
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        editingMemberId
          ? `/api/settings/members/${editingMemberId}`
          : "/api/settings/members",
        {
          method: editingMemberId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: memberName,
            email: memberEmail,
            role: memberRole,
            isTeamLeader: memberIsTeamLeader,
            teamLeaderId: memberIsTeamLeader ? null : memberTeamLeaderId,
          }),
        },
      );

      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || "Não foi possível salvar o usuário.");
      }

      setMemberModal(false);
      setSuccess(payload.message || "Usuário salvo.");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível salvar o usuário.",
      );
    } finally {
      setSaving(false);
    }
  }

  function removeMember(id: string) {
    const member=data?.members.find(m=>m.id===id);if(member)setHandoffTarget({mode:"REMOVE",sourceUserId:member.user.id,memberId:member.id,active:member.active});
  }

  async function resetMemberMfa(
    member: SettingsData["members"][number],
  ) {
    const isCurrentUser = member.user.id === data?.currentUser.id;
    const confirmed = window.confirm(
      isCurrentUser
        ? "Redefinir seu autenticador? Sua sessão será encerrada e, no próximo login, você precisará ler um novo QR Code."
        : `Redefinir o autenticador de ${member.user.name}? As sessões desse colaborador serão encerradas e um novo QR Code aparecerá no próximo login.`,
    );

    if (!confirmed) return;

    setResettingMfaId(member.id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`/api/settings/members/${member.id}/mfa`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error || "Não foi possível redefinir o autenticador.",
        );
      }

      setSuccess(payload.message || "Autenticador redefinido.");

      if (isCurrentUser) {
        window.setTimeout(() => {
          window.location.assign("/login");
        }, 1200);
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível redefinir o autenticador.",
      );
    } finally {
      setResettingMfaId(null);
    }
  }

  async function resendMemberInvite(
    member: SettingsData["members"][number],
  ) {
    setResendingInviteId(member.id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `/api/settings/members/${member.id}/resend-invite`,
        { method: "POST" },
      );
      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || "Não foi possível reenviar o convite.");
      }

      setSuccess(payload.message || "Novo convite enviado.");
      setInviteToResend(null);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível reenviar o convite.",
      );
    } finally {
      setResendingInviteId(null);
    }
  }

  async function changePassword() {
    if (newPassword.length < 8) {
      setError("A nova senha deve possuir pelo menos 8 caracteres.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const supabase = createSupabaseClient();
      const { error: passwordError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (passwordError) throw passwordError;

      setNewPassword("");
      setPasswordModal(false);
      setSuccess("Senha atualizada com sucesso.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível alterar a senha.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) {
    return (
      <FortunoLoading variant="page" label="Carregando"/>
    );
  }

  if (!data) {
    return <Alert color="red">{error || "Configurações indisponíveis."}</Alert>;
  }

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="center">
        <Stack gap={2}>
          <Text size="xs" fw={700} c="dimmed" tt="uppercase" lts={0.8}>
            Fortuno Hub
          </Text>
          <Title order={2}>Configurações</Title>
        </Stack>

        <Badge color={roleColors[data.currentUser.role]} variant="light" size="lg">
          {roleLabels[data.currentUser.role]}
        </Badge>
      </Group>

      {error && (
        <Alert color="red" withCloseButton onClose={() => setError("")}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert color="green" withCloseButton onClose={() => setSuccess("")}>
          {success}
        </Alert>
      )}

      <Paper withBorder radius="lg" p={0} style={{ overflow: "hidden" }}>
        <SimpleGrid cols={{ base: 2, md: 4 }} spacing={0}>
          <Metric label="Equipe" value={data.members.length} />
          <Metric label="Clientes ativos" value={data.summary.activeClients} bordered />
          <Metric label="Importações" value={data.summary.imports} bordered />
          <Metric
            label="Operação aberta"
            value={data.summary.openTickets + data.summary.activeOnboardings}
            bordered
          />
        </SimpleGrid>
      </Paper>

      <Tabs value={settingsTab} onChange={value=>{setSettingsTab(value);const url=new URL(window.location.href);if(value)url.searchParams.set("tab",value);window.history.replaceState(null,"",url.pathname+url.search);}}>
        <Tabs.List>
          <Tabs.Tab value="organization" leftSection={<IconBuilding size={16} />}>
            Organização
          </Tabs.Tab>
          <Tabs.Tab value="team" leftSection={<IconUsers size={16} />}>
            Equipe
          </Tabs.Tab>
          <Tabs.Tab value="permissions" leftSection={<IconShieldCheck size={16} />}>
            Perfis
          </Tabs.Tab>
          <Tabs.Tab value="security" leftSection={<IconKey size={16} />}>
            Segurança
          </Tabs.Tab>
          <Tabs.Tab value="audit" leftSection={<IconActivity size={16} />}>
            Auditoria
          </Tabs.Tab>
          {data.currentUser.canAdminister&&<Tabs.Tab value="apis" leftSection={<IconActivity size={16}/>}>APIs de IA</Tabs.Tab>}
          {data.currentUser.canAdminister&&<Tabs.Tab value="mcp" leftSection={<IconActivity size={16}/>}>MCP Conta Azul</Tabs.Tab>}
          {data.currentUser.canAdminister&&<Tabs.Tab value="connections" leftSection={<IconActivity size={16}/>}>Conexões</Tabs.Tab>}
        </Tabs.List>

        {data.currentUser.canAdminister&&<Tabs.Panel value="mcp" pt="lg">{settingsTab==="mcp"&&<ContaAzulMcpUsagePanel/>}</Tabs.Panel>}
        {data.currentUser.canAdminister&&<Tabs.Panel value="connections" pt="lg">{settingsTab==="connections"&&<ConnectionsPanel/>}</Tabs.Panel>}
        {data.currentUser.canAdminister&&<Tabs.Panel value="apis" pt="lg">{settingsTab==="apis"&&<ApiUsagePanel/>}</Tabs.Panel>}
        <Tabs.Panel value="organization" pt="lg">
          <SimpleGrid cols={{ base: 1, xl: 2 }}>
            <Paper withBorder radius="lg" p="lg">
              <Stack gap="lg">
                <Stack gap={2}>
                  <Title order={4}>Dados da organização</Title>
                  <Text size="sm" c="dimmed">
                    Informações utilizadas em todo o ambiente do Fortuno Hub.
                  </Text>
                </Stack>

                <TextInput
                  label="Nome da organização"
                  value={organizationName}
                  onChange={(event) =>
                    setOrganizationName(event.currentTarget.value)
                  }
                  disabled={!data.currentUser.canAdminister}
                  required
                />

                <TextInput
                  label="CNPJ"
                  value={document}
                  onChange={(event) =>
                    setDocument(formatDocument(event.currentTarget.value))
                  }
                  placeholder="00.000.000/0000-00"
                  disabled={!data.currentUser.canAdminister}
                />

                <TextInput
                  label="Seu nome"
                  value={userName}
                  onChange={(event) => setUserName(event.currentTarget.value)}
                  disabled={!data.currentUser.canAdminister}
                />

                <Group justify="flex-end">
                  <Button
                    onClick={() => void saveOrganization()}
                    loading={saving}
                    disabled={!data.currentUser.canAdminister}
                  >
                    Salvar alterações
                  </Button>
                </Group>
              </Stack>
            </Paper>

            <Paper withBorder radius="lg" p="lg">
              <Stack gap="lg">
                <Stack gap={2}>
                  <Title order={4}>Ambiente</Title>
                  <Text size="sm" c="dimmed">
                    Estado das conexões utilizadas pelo sistema.
                  </Text>
                </Stack>

                <Integration
                  label="Banco PostgreSQL"
                  active={data.integrationStatus.database}
                />
                <Integration
                  label="Autenticação Supabase"
                  active={data.integrationStatus.supabase}
                />
                <Integration
                  label="Convites por e-mail"
                  active={data.integrationStatus.userInvites}
                  detail={
                    data.integrationStatus.userInvites
                      ? "Service Role configurada"
                      : "Adicione SUPABASE_SERVICE_ROLE_KEY ao .env"
                  }
                />

                <Text size="xs" c="dimmed">
                  Organização criada em {formatDate(data.organization.createdAt)}.
                </Text>
              </Stack>
            </Paper>
          </SimpleGrid>
        </Tabs.Panel>

        <Tabs.Panel value="team" pt="lg">
          <Paper withBorder radius="lg" style={{ overflow: "hidden" }}>
            <Group justify="space-between" p="lg">
              <Stack gap={1}>
                <Title order={4}>Equipe da organização</Title>
                <Text size="sm" c="dimmed">
                  Usuários vinculados ao ambiente. Convites pendentes recebem
                  até três lembretes automáticos, com intervalo de 24 horas.
                </Text>
              </Stack>

              {data.currentUser.canAdminister&&<Button variant="light" onClick={()=>setHandoffTarget({mode:"TRANSFER"})}>Transferir carteira</Button>}
              <FilterPanel title="Filtros de perfis"><Group>
                <TextInput
                  placeholder="Buscar usuário"
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                  leftSection={<IconSearch size={16} />}
                />
                <Button
                  leftSection={<IconPlus size={16} />}
                  onClick={openInvite}
                  disabled={!data.currentUser.canAdminister}
                >
                  Convidar usuário
                </Button>
              </Group></FilterPanel>
            </Group>

            <ScrollArea>
              <Table miw={850} verticalSpacing="sm" horizontalSpacing="lg">
                <Table.Thead>
                  <Table.Tr>
                     <Table.Th>Usuário</Table.Th>
                     <Table.Th>Perfil</Table.Th>
                     <Table.Th>Equipe</Table.Th>
                     <Table.Th>Situação</Table.Th>
                     <Table.Th>Status do acesso</Table.Th>
                     <Table.Th>Vinculado em</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {filteredMembers.map((member) => (
                    <Table.Tr key={member.id}>
                      <Table.Td>
                        <Group gap="sm">
                          <Avatar src={member.user.avatar} color={roleColors[member.role]}>
                            {member.user.name.slice(0, 1).toUpperCase()}
                          </Avatar>
                          <Stack gap={0}>
                            <Text fw={600} size="sm">{member.user.name}</Text>
                            <Text size="xs" c="dimmed">{member.user.email}</Text>
                          </Stack>
                        </Group>
                      </Table.Td>
                       <Table.Td>
                         <Badge color={roleColors[member.role]} variant="light">
                           {roleLabels[member.role]}
                         </Badge>
                       </Table.Td>
                       <Table.Td>
                         {member.isTeamLeader ? (
                           <Stack gap={2}>
                             <Badge color="blue" variant="light" w="fit-content">
                               Líder de equipe
                             </Badge>
                             <Text size="xs" c="dimmed">
                               {member.teamMembersCount} colaborador(es)
                             </Text>
                           </Stack>
                         ) : member.teamLeader ? (
                           <Stack gap={2}>
                             <Text size="sm" fw={600}>{member.teamLeader.name}</Text>
                             <Text size="xs" c="dimmed">Líder responsável</Text>
                           </Stack>
                         ) : (
                           <Text size="sm" c="dimmed">Sem líder definido</Text>
                         )}
                       </Table.Td>
                       <Table.Td><Switch checked={member.active!==false} label={member.active===false?"Inativo":"Ativo"} aria-label={`${member.active===false?"Ativar":"Inativar"} colaborador ${member.user.name}`} color="teal" disabled={!data.currentUser.canAdminister||member.role==="MASTER"||member.user.id===data.currentUser.id||accessBusy} onChange={()=>{if(member.active!==false)setHandoffTarget({mode:"DEACTIVATE",sourceUserId:member.user.id,memberId:member.id,active:member.active});else{setAccessError("");setAccessTarget(member);}}}/></Table.Td>
                       <Table.Td>
                         <Stack gap={2}>
                           <Badge
                             color={accessStatusData[member.accessStatus].color}
                             variant="light"
                             w="fit-content"
                             leftSection={
                               member.accessStatus === "CONFIGURED"
                                 ? <IconCheck size={11} />
                                 : undefined
                             }
                           >
                             {accessStatusData[member.accessStatus].label}
                           </Badge>
                           <Text size="xs" c="dimmed">
                             {member.lastSignInAt
                               ? `Último acesso: ${formatDate(member.lastSignInAt)}`
                               : accessStatusData[member.accessStatus].detail}
                           </Text>
                           {member.active!==false&&member.accessStatus === "PENDING" && (
                             <Button
                               variant="light"
                               color="orange"
                               size="compact-xs"
                               w="fit-content"
                               mt={4}
                               leftSection={<IconMailForward size={14} />}
                               loading={resendingInviteId === member.id}
                               onClick={() => setInviteToResend(member)}
                               disabled={
                                 !data.currentUser.canAdminister ||
                                 !data.integrationStatus.userInvites
                               }
                             >
                               Reenviar convite
                             </Button>
                           )}
                         </Stack>
                       </Table.Td>
                       <Table.Td>{formatDate(member.createdAt)}</Table.Td>
                      <Table.Td>
                        <Group justify="flex-end" gap={4}>
                          {(data.currentUser.canAdminister||member.user.id===data.currentUser.id)&&<ProfilePhotoEditor memberId={member.id} name={member.user.name} avatar={member.user.avatar} onSaved={load}/>}
                          <ActionIcon
                            variant="subtle"
                            color="blue"
                            title="Redefinir autenticador"
                            aria-label={`Redefinir autenticador de ${member.user.name}`}
                            loading={resettingMfaId === member.id}
                            onClick={() => void resetMemberMfa(member)}
                            disabled={
                              !data.currentUser.canAdminister ||
                              (member.role === "MASTER" &&
                                member.user.id !== data.currentUser.id)
                            }
                          >
                            <IconKey size={16} />
                          </ActionIcon>
                          <ActionIcon
                            variant="subtle"
                            onClick={() => openEdit(member)}
                            disabled={
                              !data.currentUser.canAdminister ||
                              member.role === "MASTER"
                            }
                          >
                            <IconEdit size={16} />
                          </ActionIcon>
                          <ActionIcon
                            variant="subtle"
                            color="red"
                            onClick={() => void removeMember(member.id)}
                            disabled={
                              !data.currentUser.canAdminister ||
                              member.role === "MASTER" ||
                              member.user.id === data.currentUser.id
                            }
                          >
                            <IconTrash size={16} />
                          </ActionIcon>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea>
          </Paper>
        </Tabs.Panel>

        <Tabs.Panel value="permissions" pt="lg">
          <Paper withBorder p="lg" radius="lg" mb="lg"><Stack><Title order={4}>Fotos dos perfis</Title><SimpleGrid cols={{base:1,sm:2,lg:3}}>{data.members.map(member=><Group key={member.id}><Avatar src={member.user.avatar} size={52} radius="xl">{member.user.name.slice(0,1)}</Avatar><Stack gap={3}><Text size="sm" fw={600}>{member.user.name}</Text>{(data.currentUser.canAdminister||member.user.id===data.currentUser.id)&&<ProfilePhotoEditor memberId={member.id} name={member.user.name} avatar={member.user.avatar} onSaved={load}/>}</Stack></Group>)}</SimpleGrid></Stack></Paper>
          <PermissionsManager />
        </Tabs.Panel>

        <Tabs.Panel value="security" pt="lg">
          <SimpleGrid cols={{ base: 1, xl: 2 }}>
            <Paper withBorder radius="lg" p="lg">
              <Stack gap="lg">
                <Stack gap={2}>
                  <Title order={4}>Senha</Title>
                  <Text size="sm" c="dimmed">
                    Altere a senha do usuário autenticado.
                  </Text>
                </Stack>
                <Button variant="default" onClick={() => setPasswordModal(true)}>
                  Alterar minha senha
                </Button>
              </Stack>
            </Paper>

            <Paper withBorder radius="lg" p="lg">
              <Stack gap="md">
                <Stack gap={2}>
                  <Title order={4}>Sessão e proteção</Title>
                  <Text size="sm" c="dimmed">
                    Autenticação gerenciada pelo Supabase.
                  </Text>
                </Stack>
                <Integration label="Sessão autenticada" active />
                <Integration
                  label="Autenticador obrigatório por usuário"
                  active
                />
                <Integration label="Isolamento por organização" active />
                <Integration label="Auditoria de alterações" active />
              </Stack>
            </Paper>
          </SimpleGrid>
        </Tabs.Panel>

        <Tabs.Panel value="audit" pt="lg">
          <Paper withBorder radius="lg" style={{ overflow: "hidden" }}>
            <Group justify="space-between" p="lg">
              <Stack gap={1}>
                <Title order={4}>Auditoria</Title>
                <Text size="sm" c="dimmed">
                  Últimas 100 ações registradas pelos usuários da organização.
                </Text>
              </Stack>
              <ActionIcon variant="default" size="lg" onClick={() => void load()}>
                <IconRefresh size={17} />
              </ActionIcon>
            </Group>

            <ScrollArea>
              <Table miw={850} verticalSpacing="sm" horizontalSpacing="lg">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Usuário</Table.Th>
                    <Table.Th>Ação</Table.Th>
                    <Table.Th>Entidade</Table.Th>
                    <Table.Th>Data</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.audit.map((item) => (
                    <Table.Tr key={item.id}>
                      <Table.Td>
                        <Text fw={600} size="sm">{item.user.name}</Text>
                        <Text size="xs" c="dimmed">{item.user.email}</Text>
                      </Table.Td>
                      <Table.Td>{item.action}</Table.Td>
                      <Table.Td>
                        <Badge variant="light" color="gray">{item.entity}</Badge>
                      </Table.Td>
                      <Table.Td>{formatDate(item.createdAt)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea>
          </Paper>
        </Tabs.Panel>
      </Tabs>

      {handoffTarget&&<MemberHandoffDialog target={handoffTarget} onClose={()=>setHandoffTarget(null)} onDone={message=>{setHandoffTarget(null);void load().then(()=>setSuccess(message));}}/>}
      <Modal opened={Boolean(accessTarget)} onClose={()=>{if(!accessBusy)setAccessTarget(null);}} title={accessTarget?.active===false?"Ativar colaborador":"Inativar colaborador"} centered closeOnClickOutside={!accessBusy} closeOnEscape={!accessBusy}>
        <Stack>{accessError&&<Alert color="red">{accessError}</Alert>}<Text fw={600}>{accessTarget?.user.name}</Text><Text size="sm">{accessTarget?.active===false?"O colaborador voltará a ter acesso ao Hub, com o perfil e os vínculos já cadastrados.":"O acesso ao Hub será bloqueado, inclusive nas próximas requisições de sessões abertas. Cadastro, tarefas, vínculos e histórico serão mantidos."}</Text><Group justify="flex-end"><Button variant="default" disabled={accessBusy} onClick={()=>setAccessTarget(null)}>Cancelar</Button><Button color={accessTarget?.active===false?"teal":"orange"} loading={accessBusy} onClick={()=>void changeMemberAccess()}>{accessTarget?.active===false?"Ativar":"Inativar"}</Button></Group></Stack>
      </Modal>
      <Modal
        opened={Boolean(inviteToResend)}
        onClose={() => {
          if (!resendingInviteId) setInviteToResend(null);
        }}
        title="Reenviar convite"
        centered
        radius="lg"
        closeOnClickOutside={!resendingInviteId}
        closeOnEscape={!resendingInviteId}
      >
        <Stack gap="md">
          <Alert
            color="orange"
            variant="light"
            title="Gerar um novo link de ativação?"
            icon={<IconMailForward size={19} />}
          >
            O colaborador receberá um novo e-mail para concluir a criação da
            senha e configurar o autenticador.
          </Alert>

          {inviteToResend && (
            <Paper withBorder radius="md" p="md">
              <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                Colaborador
              </Text>
              <Text fw={700} mt={4}>
                {inviteToResend.user.name}
              </Text>
              <Text size="sm" c="dimmed">
                {inviteToResend.user.email}
              </Text>
            </Paper>
          )}

          <Text size="xs" c="dimmed">
            Se o acesso continuar pendente, o FortunoHub também enviará até
            três lembretes automáticos, respeitando o intervalo de 24 horas.
          </Text>

          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => setInviteToResend(null)}
              disabled={Boolean(resendingInviteId)}
            >
              Cancelar
            </Button>
            <Button
              color="orange"
              leftSection={<IconMailForward size={16} />}
              loading={Boolean(resendingInviteId)}
              onClick={() => {
                if (inviteToResend) void resendMemberInvite(inviteToResend);
              }}
            >
              Sim, reenviar convite
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={memberModal}
        onClose={() => setMemberModal(false)}
        title={editingMemberId ? "Editar usuário" : "Convidar usuário"}
        centered
      >
        <Stack gap="md">
          <TextInput
            label="Nome"
            value={memberName}
            onChange={(event) => setMemberName(event.currentTarget.value)}
            required
          />
          <TextInput
            label="E-mail"
            value={memberEmail}
            onChange={(event) => setMemberEmail(event.currentTarget.value)}
            disabled={Boolean(editingMemberId)}
            required
          />
          <Select
            label="Perfil"
            data={roleOptions}
            value={memberRole}
            onChange={setMemberRole}
            required
          />

          <Switch
            label="Este colaborador é líder de equipe"
            description="Líderes visualizam no Dashboard os resultados dos colaboradores vinculados a eles."
            checked={memberIsTeamLeader}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setMemberIsTeamLeader(checked);
              if (checked) setMemberTeamLeaderId(null);
            }}
          />

          <Select
            label="Líder responsável"
            description={
              teamLeaderOptions.length
                ? "Vincule o colaborador a uma das equipes existentes."
                : "Marque primeiro um colaborador como líder para formar as equipes."
            }
            placeholder="Sem líder definido"
            data={teamLeaderOptions}
            value={memberTeamLeaderId}
            onChange={setMemberTeamLeaderId}
            clearable
            searchable
            disabled={memberIsTeamLeader || teamLeaderOptions.length === 0}
          />

          {!editingMemberId && !data.integrationStatus.userInvites && (
            <Alert color="orange">
              Para enviar convites, configure SUPABASE_SERVICE_ROLE_KEY no .env.
            </Alert>
          )}

          <Group justify="flex-end">
            <Button variant="default" onClick={() => setMemberModal(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void saveMember()}
              loading={saving}
              disabled={
                memberName.trim().length < 2 ||
                !memberRole ||
                (!editingMemberId && !memberEmail.includes("@"))
              }
            >
              {editingMemberId ? "Salvar usuário" : "Enviar convite"}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={passwordModal}
        onClose={() => setPasswordModal(false)}
        title="Alterar senha"
        centered
      >
        <Stack>
          <TextInput
            label="Nova senha"
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.currentTarget.value)}
            description="Utilize pelo menos 8 caracteres."
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setPasswordModal(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void changePassword()}
              loading={saving}
              disabled={newPassword.length < 8}
            >
              Atualizar senha
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

function Metric({
  label,
  value,
  bordered = false,
}: {
  label: string;
  value: number;
  bordered?: boolean;
}) {
  return (
    <Stack
      p="lg"
      gap={3}
      style={{
        borderLeft: bordered
          ? "1px solid var(--mantine-color-gray-2)"
          : undefined,
      }}
    >
      <Text size="xs" c="dimmed" fw={600}>{label.toUpperCase()}</Text>
      <Text fw={750} fz={26}>{value}</Text>
    </Stack>
  );
}

function Integration({
  label,
  active,
  detail,
}: {
  label: string;
  active: boolean;
  detail?: string;
}) {
  return (
    <Group justify="space-between">
      <Stack gap={0}>
        <Text size="sm" fw={600}>{label}</Text>
        {detail && <Text size="xs" c="dimmed">{detail}</Text>}
      </Stack>
      <Badge
        color={active ? "green" : "orange"}
        variant="light"
        leftSection={active ? <IconCheck size={12} /> : <IconX size={12} />}
      >
        {active ? "Ativo" : "Pendente"}
      </Badge>
    </Group>
  );
}
