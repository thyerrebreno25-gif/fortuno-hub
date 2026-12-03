"use client";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import type {Task,Stage,Project,TaskStatus,TransitionMember,TransitionClient,TransitionKind} from "@/modules/onboarding/project-types";
import { TransitionCreateDialog } from "@/modules/onboarding/transition-create-dialog";
import { TransitionProjectDetail } from "@/modules/onboarding/transition-project-detail";
import { TransitionTemplatePreview } from "@/modules/onboarding/transition-template-preview";
import { ProjectEditDialog } from "@/modules/onboarding/project-edit-dialog";
import { isTransition,transitionProgress } from "@/modules/onboarding/transition-workflow";
import { FilterPanel } from "@/components/filter-panel";

import { useEffect, useMemo, useState } from "react";
import {
  Accordion, ActionIcon, Alert, Badge, Button, Card, Checkbox, Divider, Drawer,
  Group, Paper, Progress, Select, SimpleGrid, Stack, Tabs,
  Text, Textarea, TextInput, ThemeIcon, Timeline, Title,
} from "@mantine/core";
import {
  IconAlertTriangle, IconArrowRight, IconBuilding, IconCalendar, IconChartBar,
  IconCheck, IconClock, IconFileDescription, IconFlag, IconListCheck, IconMessage,
  IconPlayerPause, IconPlayerPlay, IconPlus, IconRocket, IconSearch, IconSettings,
  IconTemplate, IconTimeline, IconTrash, IconUser,
} from "@tabler/icons-react";
import { TemplateManager } from "@/components/onboarding/TemplateManager";
import { useOnboarding } from "@/hooks/useOnboarding";


const statusLabel: Record<TaskStatus, string> = {
  NOT_STARTED: "Não iniciada",
  IN_PROGRESS: "Em andamento",
  WAITING_CLIENT: "Aguardando cliente",
  BLOCKED: "Bloqueada",
  COMPLETED: "Concluída",
  NOT_APPLICABLE: "Não aplicável",
};

const statusColor: Record<TaskStatus, string> = {
  NOT_STARTED: "gray",
  IN_PROGRESS: "blue",
  WAITING_CLIENT: "orange",
  BLOCKED: "red",
  COMPLETED: "green",
  NOT_APPLICABLE: "gray",
};

const stageProgress = (stage: Stage) => {
  const applicable = stage.tasks.filter((t) => t.status !== "NOT_APPLICABLE");
  return applicable.length ? Math.round((applicable.filter((t) => t.status === "COMPLETED").length / applicable.length) * 100) : 0;
};

const projectProgress = (project: Project) => isTransition(project)?transitionProgress(project):Math.round(project.stages.reduce((sum, stage) => sum + stageProgress(stage) * stage.weight, 0) / 100);
const taskElapsedSeconds = (task: Task, now = Date.now()) => task.trackedSeconds + (task.runningSince ? Math.max(0, Math.floor((now - new Date(task.runningSince).getTime()) / 1000)) : 0);
const trackedSeconds = (project: Project, now = Date.now()) => project.stages.flatMap((s) => s.tasks).reduce((sum, t) => sum + taskElapsedSeconds(t, now), 0);
const hoursLabel = (seconds = 0) => `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}min`;
const dateLabel = (value: string) => value ? new Intl.DateTimeFormat("pt-BR").format(new Date(`${value}T12:00:00`)) : "—";


export default function OnboardingPage() {
  const { templates, loading, error, refresh } = useOnboarding();
  const [activeTab, setActiveTab] = useState<string | null>("dashboard");
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [newOpened, setNewOpened] = useState(false);
  const [detail, setDetail] = useState<Project | null>(null);
  const [selectedTask, setSelectedTask] = useState<{ stageId: string; taskId: string } | null>(null);
  const [comment, setComment] = useState("");
  const [clockTick, setClockTick] = useState(()=>Date.now());
  const [members,setMembers]=useState<TransitionMember[]>([]),[clients,setClients]=useState<TransitionClient[]>([]),[userId,setUserId]=useState("");
  const [access,setAccess]=useState({canCreate:false,canEdit:false,canDelete:false});
  const [newKind,setNewKind]=useState<TransitionKind>("ONBOARDING"),[kindFilter,setKindFilter]=useState<string|null>(null);
  const [canConfigure,setCanConfigure]=useState(false),[editing,setEditing]=useState(false);

  useEffect(() => {
    if (!projects.some(project=>project.stages.some(stage=>stage.tasks.some(task=>task.runningSince)))) return;
    const interval = window.setInterval(() => setClockTick(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [projects]);

  useEffect(() => {
    let active = true;
    const loadProjects = async () => {
      setProjectsLoading(true);
      setProjectsError(null);
      try {
        const response = await fetch("/api/onboarding/projects", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Não foi possível carregar as implantações.");
        if(active){setMembers(body.members||[]);setClients(body.clients||[]);setUserId(body.currentUserId||"");setAccess({canCreate:Boolean(body.permissions?.canCreate),canEdit:Boolean(body.permissions?.canEdit),canDelete:Boolean(body.permissions?.canDelete)});}
        let loadedProjects = Array.isArray(body.projects) ? body.projects : [];

        if (!loadedProjects.length) {
          const legacy = window.localStorage.getItem("conversos:onboarding-projects:v1");
          if (legacy) {
            try {
              const legacyProjects = JSON.parse(legacy);
              if (Array.isArray(legacyProjects) && legacyProjects.length) {
                const imported = [];
                for (const legacyProject of legacyProjects) {
                  const importResponse = await fetch("/api/onboarding/projects", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(legacyProject),
                  });
                  const importBody = await importResponse.json();
                  if (importResponse.ok && importBody.project) imported.push(importBody.project);
                }
                if (imported.length) {
                  loadedProjects = imported;
                  window.localStorage.removeItem("conversos:onboarding-projects:v1");
                }
              }
            } catch {
              // Mantém o dado legado no navegador quando a importação não puder ser concluída.
            }
          }
        }

        if (active) {setProjects(loadedProjects);setCanConfigure(Boolean(body.canConfigure));const requested=new URLSearchParams(window.location.search).get('project');if(requested){const target=loadedProjects.find((project:Project)=>project.id===requested);if(target){setDetail(target);setActiveTab('projects');}}}
      } catch (loadError) {
        if (active) setProjectsError(loadError instanceof Error ? loadError.message : "Erro ao carregar implantações.");
      } finally {
        if (active) setProjectsLoading(false);
      }
    };
    void loadProjects();
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => projects.filter((p) => (!kindFilter||(p.workflowType||"ONBOARDING")===kindFilter)&&`${p.companyName} ${p.tradeName} ${p.cnpj} ${p.responsible}`.toLowerCase().includes(search.toLowerCase())), [projects, search,kindFilter]);
  const stats = useMemo(() => ({
    open: projects.filter((p) => p.status !== "COMPLETED").length,
    late: projects.filter((p) => p.status !== "COMPLETED" && p.expectedEndDate && new Date(p.expectedEndDate) < new Date()).length,
    blocked: projects.flatMap((p) => p.stages.flatMap((s) => s.tasks)).filter((t) => t.status === "BLOCKED").length,
    waiting: projects.flatMap((p) => p.stages.flatMap((s) => s.tasks)).filter((t) => t.status === "WAITING_CLIENT").length,
    avg: projects.length ? Math.round(projects.reduce((sum, p) => sum + projectProgress(p), 0) / projects.length) : 0,
    seconds: projects.reduce((sum, p) => sum + trackedSeconds(p, clockTick), 0),
  }), [projects, clockTick]);

  const projectUpdated=(project:Project)=>{setProjects(current=>current.map(item=>item.id===project.id?project:item));setDetail(current=>current?.id===project.id?project:current);};
  const openNew=(kind:TransitionKind="ONBOARDING")=>{setNewKind(kind);setNewOpened(true);};
  const updateProject = async (project: Project) => {
    const progress = projectProgress(project);
    const next = { ...project, status: progress === 100 ? "COMPLETED" as const : progress > 0 ? "IN_PROGRESS" as const : "OPEN" as const };
    setProjects((current) => current.map((p) => p.id === next.id ? next : p));
    setDetail(next);
    try {
      const response = await fetch(`/api/onboarding/projects/${next.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível salvar a implantação.");
      setProjects((current) => current.map((p) => p.id === body.project.id ? body.project : p));
      setDetail((current) => current?.id === body.project.id ? body.project : current);
    } catch (saveError) {
      setProjectsError(saveError instanceof Error ? saveError.message : "Erro ao salvar implantação.");
    }
  };

  const deleteProject = async (project: Project) => {
    const confirmed = window.confirm(
      `Excluir o onboarding de ${project.companyName}?\n\nAs tarefas e apontamentos deste onboarding serão removidos. O registro da exclusão permanecerá na auditoria.`,
    );
    if (!confirmed) return;

    setDeletingProjectId(project.id);
    setProjectsError(null);
    try {
      const response = await fetch(`/api/onboarding/projects/${project.id}`, {
        method: "DELETE",
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error || "Não foi possível excluir o onboarding.");
      }
      setProjects((current) => current.filter((item) => item.id !== project.id));
      setDetail((current) => (current?.id === project.id ? null : current));
      setSelectedTask(null);
      await refresh();
    } catch (deleteError) {
      setProjectsError(
        deleteError instanceof Error
          ? deleteError.message
          : "Não foi possível excluir o onboarding.",
      );
    } finally {
      setDeletingProjectId(null);
    }
  };

  const mutateTask = (patch: Partial<Task>) => {
    if (!detail || !selectedTask) return;
    const next = structuredClone(detail) as Project;
    const stage = next.stages.find((s) => s.id === selectedTask.stageId);
    const current = stage?.tasks.find((t) => t.id === selectedTask.taskId);
    if (!current || current.responsibleId && current.responsibleId !== userId) return;
    Object.assign(current, patch);
    updateProject(next);
  };

  const activeTask = detail && !isTransition(detail) && selectedTask ? detail.stages.find((s) => s.id === selectedTask.stageId)?.tasks.find((t) => t.id === selectedTask.taskId) : null;

  const startTimer = () => {
    if (!activeTask || activeTask.runningSince) return;
    mutateTask({ runningSince: new Date().toISOString(), status: "IN_PROGRESS" });
  };

  const pauseTimer = (stamp:number) => {
    if (!activeTask?.runningSince) return;
    const extra = Math.max(0, Math.floor((stamp - new Date(activeTask.runningSince).getTime()) / 1000));
    mutateTask({ trackedSeconds: activeTask.trackedSeconds + extra, runningSince: null, status: "IN_PROGRESS" });
  };

  const finishTimer = (stamp:number) => {
    if (!activeTask) return;
    const extra = activeTask.runningSince ? Math.max(0, Math.floor((stamp - new Date(activeTask.runningSince).getTime()) / 1000)) : 0;
    mutateTask({ trackedSeconds: activeTask.trackedSeconds + extra, runningSince: null, status: "COMPLETED" });
  };

  return (
    <Stack gap="xl">
      <Group justify="space-between" align="flex-end">
        <Stack gap={4}>
          <Text size="xs" fw={800} c="blue" tt="uppercase">Entrada e saída de clientes</Text>
          <Title order={2}>Onboarding / Offboarding</Title>
        </Stack>
        {access.canCreate&&<Group><Button variant="default" onClick={()=>openNew("OFFBOARDING")}>Novo offboarding</Button><Button leftSection={<IconPlus size={17}/>} onClick={()=>openNew()}>Novo onboarding</Button></Group>}
      </Group>

      {(error || projectsError) && <Alert color="red" icon={<IconAlertTriangle size={18} />}>{projectsError || error}</Alert>}
      {projectsLoading && <FortunoLoading variant="panel" label="Carregando processos de onboarding e offboarding"/>}

      <Tabs value={activeTab} onChange={setActiveTab} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="dashboard" leftSection={<IconChartBar size={16} />}>Dashboard</Tabs.Tab>
          <Tabs.Tab value="projects" leftSection={<IconRocket size={16} />}>Processos</Tabs.Tab>
          <Tabs.Tab value="timeline" leftSection={<IconTimeline size={16} />}>Cronograma padrão</Tabs.Tab>
          <Tabs.Tab value="templates" leftSection={<IconTemplate size={16} />}>Templates</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="dashboard" pt="xl">
          <Stack gap="xl">
            <SimpleGrid cols={{ base: 1, sm: 2, xl: 6 }}>
              {([
                ["Em aberto", stats.open, IconRocket], ["Atrasados", stats.late, IconAlertTriangle], ["Bloqueadas", stats.blocked, IconFlag],
                ["Aguardando cliente", stats.waiting, IconUser], ["Conclusão média", `${stats.avg}%`, IconChartBar], ["Horas registradas", hoursLabel(stats.seconds), IconClock],
              ] as const).map(([label, value, Icon]) => (
                <Paper key={label} withBorder radius="lg" p="lg"><Group justify="space-between"><Stack gap={2}><Text size="sm" c="dimmed">{label}</Text><Text fw={800} fz={28}>{value}</Text></Stack><ThemeIcon variant="light" size={40} radius="md"><Icon size={20} /></ThemeIcon></Group></Paper>
              ))}
            </SimpleGrid>

            <SimpleGrid cols={{ base: 1, lg: 3 }}>
              <Card withBorder radius="lg" p="xl" style={{ gridColumn: "span 2" }}>
                <Stack gap="lg">
                  <Group justify="space-between"><Stack gap={2}><Text fw={800} fz="lg">Processos ativos</Text><Text size="sm" c="dimmed">Visão rápida da entrada e saída de clientes.</Text></Stack><Button variant="light" onClick={() => setActiveTab("projects")}>Ver todos</Button></Group>
                  {projects.slice(0, 5).map((p) => <Paper key={p.id} withBorder p="md" radius="md"><Group justify="space-between" align="center"><Stack gap={2} style={{ flex: 1 }}><Group><Text fw={700}>{p.companyName}</Text><Badge variant="light">{projectProgress(p)}%</Badge></Group><Progress value={projectProgress(p)} size="sm" radius="xl" /></Stack><Text size="sm" c="dimmed" ml="lg">Entrega {dateLabel(p.expectedEndDate)}</Text></Group></Paper>)}
                  {!projects.length && <Text c="dimmed">Nenhum processo iniciado. Crie um onboarding ou offboarding.</Text>}
                </Stack>
              </Card>
              <Card withBorder radius="lg" p="xl"><Stack gap="lg"><Text fw={800} fz="lg">Próximos passos</Text><Paper bg="blue.0" p="md" radius="md"><Text size="xs" fw={800} c="blue" tt="uppercase">Sugestão</Text><Text fw={700} mt={4}>{projects.length ? "Abra uma implantação e avance as primeiras tarefas." : "Crie o primeiro onboarding usando o template padrão."}</Text></Paper><Divider /><Text size="sm" c="dimmed">O onboarding só é concluído após operação assistida, apresentação de resultados, relatório final e passagem para os operadores fixos.</Text></Stack></Card>
            </SimpleGrid>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="projects" pt="xl">
          <Stack gap="lg">
            <Group justify="space-between"><FilterPanel title="Filtros de implantações"><TextInput leftSection={<IconSearch size={16} />} placeholder="Pesquisar empresa, CNPJ ou responsável" value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={{ base: "100%", sm: 420 }} /></FilterPanel><Select aria-label="Tipo de processo" clearable placeholder="Entrada e saída" data={[{value:"ONBOARDING",label:"Onboarding"},{value:"OFFBOARDING",label:"Offboarding"}]} value={kindFilter} onChange={setKindFilter}/></Group>
            <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }}>
              {filtered.map((p) => {
                const progress = projectProgress(p); const blocked = p.stages.flatMap((s) => s.tasks).filter((t) => t.status === "BLOCKED").length; const waiting = p.stages.flatMap((s) => s.tasks).filter((t) => t.status === "WAITING_CLIENT").length;
                return (
                  <Card key={p.id} withBorder radius="lg" p="xl">
                    <Stack gap="lg">
                      <Group justify="space-between">
                        <Group>
                          <ThemeIcon size={44} radius="md" variant="light"><IconBuilding size={22} /></ThemeIcon>
                          <Stack gap={0}>
                            <Text fw={800}>{p.companyName}</Text><Badge size="xs" variant="light">{p.workflowType==="OFFBOARDING"?"Offboarding":"Onboarding"}</Badge>
                            <Text size="sm" c="dimmed">{p.tradeName || p.cnpj || "Projeto de implantação"}</Text>
                          </Stack>
                        </Group>
                        <Badge color={p.status === "COMPLETED" ? "green" : "blue"}>
                          {p.status === "COMPLETED" ? "Concluído" : p.status === "IN_PROGRESS" ? "Em andamento" : "Não iniciado"}
                        </Badge>
                      </Group>
                      <Stack gap={7}>
                        <Group justify="space-between"><Text size="sm" fw={700}>Progresso</Text><Text size="sm" fw={800}>{progress}%</Text></Group>
                        <Progress value={progress} radius="xl" size="md" />
                      </Stack>
                      <SimpleGrid cols={3}>
                        <Paper withBorder p="sm"><Text size="xs" c="dimmed">Prazo</Text><Text size="sm" fw={700}>{dateLabel(p.expectedEndDate)}</Text></Paper>
                        <Paper withBorder p="sm"><Text size="xs" c="dimmed">Bloqueios</Text><Text fw={700}>{blocked}</Text></Paper>
                        <Paper withBorder p="sm"><Text size="xs" c="dimmed">Aguardando</Text><Text fw={700}>{waiting}</Text></Paper>
                      </SimpleGrid>
                      <Group justify="space-between">
                        <Text size="sm" c="dimmed"><IconClock size={14} style={{ verticalAlign: "middle" }} /> {hoursLabel(trackedSeconds(p, clockTick))}</Text>
                        <Group gap={6}>
                          {access.canDelete&&<ActionIcon
                            color="red"
                            variant="light"
                            loading={deletingProjectId === p.id}
                            onClick={() => void deleteProject(p)}
                            aria-label={`Excluir onboarding de ${p.companyName}`}
                            title="Excluir onboarding"
                          >
                            <IconTrash size={16} />
                          </ActionIcon>}
                          <Button variant="subtle" rightSection={<IconArrowRight size={16} />} onClick={() => setDetail(p)}>Abrir {p.workflowType==="OFFBOARDING"?"offboarding":"onboarding"}</Button>
                        </Group>
                      </Group>
                    </Stack>
                  </Card>
                );
              })}
              {!filtered.length && <Paper withBorder p="xl" radius="lg"><Text c="dimmed">Nenhuma implantação encontrada.</Text></Paper>}
            </SimpleGrid>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="timeline" pt="xl">
          <Paper withBorder radius="lg" p="xl"><Stack gap="xl"><Stack gap={4}><Text fw={800} fz="lg">Cronograma padrão — 30 dias</Text><Text c="dimmed">As duas primeiras semanas são voltadas à parametrização; as duas últimas, à operação assistida, validação e entrega.</Text></Stack><Timeline active={4} bulletSize={34} lineWidth={3}><Timeline.Item bullet={<IconCalendar size={17} />} title="Semana 1 — Comercial, Financeiro interno e kickoff"><Text size="sm" c="dimmed">Dados, contrato, cobrança, preparação, primeira reunião e coleta antecipada.</Text></Timeline.Item><Timeline.Item bullet={<IconSettings size={17} />} title="Semana 2 — Acessos, integrações e desenho dos processos"><Text size="sm" c="dimmed">Bancos, recebimentos, sistemas, Conta Azul e segunda reunião.</Text></Timeline.Item><Timeline.Item bullet={<IconListCheck size={17} />} title="Semana 3 — Implantação operacional"><Text size="sm" c="dimmed">Contas a receber, contas a pagar, cartões, cadastros e conciliação inicial.</Text></Timeline.Item><Timeline.Item bullet={<IconCheck size={17} />} title="Semana 4 — Primeira janela, estabilização e encerramento"><Text size="sm" c="dimmed">Pagamentos, acompanhamento, resultados, relatório final e passagem operacional.</Text></Timeline.Item></Timeline></Stack></Paper>
        </Tabs.Panel>

        <Tabs.Panel value="templates" pt="xl">
          <Stack gap="xl">
            <TransitionTemplatePreview canCreate={access.canCreate} onUse={openNew}/>

            <Stack gap="sm">
              <Group justify="space-between"><Stack gap={2}><Text fw={900} fz="lg">Modelos anteriores e personalizados</Text><Text size="sm" c="dimmed">Os modelos existentes permanecem disponíveis. Os novos processos usam o padrão apresentado acima.</Text></Stack></Group>
              <TemplateManager templates={templates} loading={loading} onRefresh={refresh} />
            </Stack>
          </Stack>
        </Tabs.Panel>
      </Tabs>

      {newOpened&&<TransitionCreateDialog initialKind={newKind} members={members} clients={clients} onClose={()=>setNewOpened(false)} onCreated={project=>{setProjects(current=>[project,...current]);setNewOpened(false);setActiveTab("projects");}}/>}

      <Drawer opened={Boolean(detail)} onClose={() => { setDetail(null); setSelectedTask(null); }} position="right" size="92%" title={detail ? `${detail.workflowType==="OFFBOARDING"?"Offboarding":"Onboarding"} • ${detail.companyName}` : "Processo"}>
        {detail && <Stack gap="xl"><SimpleGrid cols={{ base: 1, sm: 2, xl: 5 }}><Paper withBorder p="lg"><Text size="xs" c="dimmed">Progresso</Text><Text fw={800} fz={28}>{projectProgress(detail)}%</Text></Paper><Paper withBorder p="lg"><Text size="xs" c="dimmed">Início</Text><Text fw={700}>{dateLabel(detail.startDate)}</Text></Paper><Paper withBorder p="lg"><Text size="xs" c="dimmed">Entrega</Text><Text fw={700}>{dateLabel(detail.expectedEndDate)}</Text></Paper><Paper withBorder p="lg"><Text size="xs" c="dimmed">Supervisor</Text><Text fw={700}>{detail.supervisor || detail.responsible || "Não definido"}</Text><Text size="xs" c="dimmed">{detail.team || "Equipe não definida"}</Text></Paper><Paper withBorder p="lg"><Text size="xs" c="dimmed">Timesheet</Text><Text fw={700}>{hoursLabel(trackedSeconds(detail, clockTick))}</Text></Paper></SimpleGrid><Progress value={projectProgress(detail)} size="xl" radius="xl" />
          {canConfigure&&access.canEdit&&<Group justify="flex-end"><Button variant="light" leftSection={<IconSettings size={16}/>} onClick={()=>setEditing(true)}>Editar processo</Button></Group>}
          {editing&&<ProjectEditDialog project={detail} members={members} onClose={()=>setEditing(false)} onSaved={projectUpdated}/>}
          {isTransition(detail)?<TransitionProjectDetail project={detail} userId={userId} canEdit={access.canEdit} now={clockTick} onUpdated={projectUpdated}/>:<>
          <Accordion multiple variant="separated" defaultValue={detail.stages.slice(0, 2).map((s) => s.id)}>
            {detail.stages.map((stage) => <Accordion.Item key={stage.id} value={stage.id}><Accordion.Control><Group justify="space-between" pr="md"><Stack gap={0}><Text fw={800}>{stage.name}</Text><Text size="xs" c="dimmed">{stage.department} • peso {stage.weight}%</Text></Stack><Badge variant="light">{stageProgress(stage)}%</Badge></Group></Accordion.Control><Accordion.Panel><Stack gap="sm">{stage.tasks.map((t) => <Paper key={t.id} withBorder radius="md" p="md"><Group justify="space-between" align="center"><Group align="flex-start" style={{ flex: 1 }}><Checkbox disabled={!access.canEdit||Boolean(t.responsibleId&&t.responsibleId!==userId)} checked={t.status === "COMPLETED"} onChange={(e) => { const next = structuredClone(detail) as Project; const target = next.stages.find((s) => s.id === stage.id)?.tasks.find((x) => x.id === t.id); if (target) target.status = e.currentTarget.checked ? "COMPLETED" : "NOT_STARTED"; updateProject(next); }} mt={3} /><Stack gap={3}><Text fw={700}>{t.title}</Text>{t.responsibleName&&<Text size="xs" c="dimmed">{t.responsibleName}</Text>}<Group gap="xs"><Badge size="sm" color={statusColor[t.status]} variant="light">{statusLabel[t.status]}</Badge><Text size="xs" c="dimmed">Previsto {t.estimatedMinutes}min • Realizado {hoursLabel(taskElapsedSeconds(t, clockTick))}</Text></Group></Stack></Group><Button variant="subtle" onClick={() => setSelectedTask({ stageId: stage.id, taskId: t.id })}>Detalhes</Button></Group></Paper>)}</Stack></Accordion.Panel></Accordion.Item>)}
          </Accordion>
          {projectProgress(detail) === 100 && <Alert color="green" icon={<IconCheck size={18} />} title="Implantação concluída">O próximo passo será gerar o cliente operacional com os dados, bancos, cartões, adquirentes e configurações coletados no onboarding.</Alert>}
          </>}
        </Stack>}
      </Drawer>

      <Drawer opened={Boolean(activeTask)} onClose={() => setSelectedTask(null)} position="right" size="lg" title="Detalhes da atividade" overlayProps={{ backgroundOpacity: 0.25 }}>
        {activeTask && <Stack gap="xl"><Stack gap={4}><Text fw={800} fz="lg">{activeTask.title}</Text><Badge color={statusColor[activeTask.status]} variant="light" w="fit-content">{statusLabel[activeTask.status]}</Badge></Stack><Paper withBorder p="lg" radius="md"><Group align="flex-start"><ThemeIcon variant="light"><IconFileDescription size={18} /></ThemeIcon><Stack gap={4}><Text fw={700}>Como executar</Text><Text size="sm" c="dimmed">{activeTask.tip}</Text></Stack></Group></Paper><Select label="Status" value={activeTask.status} data={Object.entries(statusLabel).map(([value, label]) => ({ value, label }))} onChange={(value) => mutateTask({ status: (value || "NOT_STARTED") as TaskStatus })} /><SimpleGrid cols={2}><Paper withBorder p="md"><Text size="xs" c="dimmed">Tempo previsto</Text><Text fw={800}>{activeTask.estimatedMinutes} min</Text></Paper><Paper withBorder p="md"><Text size="xs" c="dimmed">Tempo realizado</Text><Text fw={900} fz={24}>{hoursLabel(taskElapsedSeconds(activeTask, clockTick))}</Text><Text size="xs" c={activeTask.runningSince ? "green" : "dimmed"}>{activeTask.runningSince ? "Cronômetro em execução" : "Cronômetro parado"}</Text></Paper></SimpleGrid><Group grow><Button leftSection={<IconPlayerPlay size={16} />} disabled={Boolean(activeTask.runningSince) || activeTask.status === "COMPLETED"} onClick={startTimer}>{activeTask.trackedSeconds > 0 ? "Continuar" : "Iniciar"}</Button><Button variant="default" leftSection={<IconPlayerPause size={16} />} disabled={!activeTask.runningSince} onClick={()=>pauseTimer(Date.now())}>Pausar</Button><Button color="green" leftSection={<IconCheck size={16} />} disabled={activeTask.status === "COMPLETED"} onClick={()=>finishTimer(Date.now())}>Finalizar</Button></Group><Divider label="Comentários e histórico" labelPosition="left" /><Stack gap="sm">{activeTask.comments.map((c, i) => <Paper key={i} withBorder p="md"><Group justify="space-between"><Text fw={700} size="sm">{c.author}</Text><Text size="xs" c="dimmed">{c.date}</Text></Group><Text size="sm" mt={5}>{c.text}</Text></Paper>)}{!activeTask.comments.length && <Text size="sm" c="dimmed">Nenhum comentário registrado.</Text>}</Stack><Textarea label="Novo comentário" placeholder="Ex.: acesso solicitado ao cliente em 30/07..." minRows={3} value={comment} onChange={(e) => setComment(e.currentTarget.value)} /><Button leftSection={<IconMessage size={16} />} disabled={!comment.trim()} onClick={() => { mutateTask({ comments: [...activeTask.comments, { author: "Usuário atual", text: comment.trim(), date: new Date().toLocaleString("pt-BR") }] }); setComment(""); }}>Adicionar comentário</Button></Stack>}
      </Drawer>
    </Stack>
  );
}
