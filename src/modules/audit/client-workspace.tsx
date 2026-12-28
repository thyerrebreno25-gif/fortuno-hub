"use client";
import {AuditResultOverview,AuditDirectorCoverage,type AuditOverviewSummary} from "./result-overview";
import {ImportFileDropzone} from "@/components/files/import-file-dropzone";
import {ClosingPendingPanel} from "./closing-pending-panel";
import {AuditReadingSummary,AuditWorkflowAside,AuditHistoryPanel,AuditBasePanel} from "./workspace-panels";
import styles from "./portfolio.module.css";
import {AuditPilotPanel} from "./pilot-panel";
import {operatorClientGroups} from "./operator-groups";
import {statementControl} from "./statement-policy";
import {AuditJobNotice,type AuditJob} from "./job-notice";
import {FortunoLoading} from "@/components/ui/fortuno-loading";

import { useEffect, useMemo, useRef, useState } from "react";
import {AuditBulkAssignment} from "./bulk-assignment";
import {AuditBulkReview} from "./bulk-review";
import {AuditFindingSuggestion} from "./finding-suggestion";
import {auditFindingSuggestion} from "./finding-suggestions";
import Link from "next/link";
import {
  Accordion,
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  FileButton,
  Group,
  Modal,
  Paper,
  Progress,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
  Tabs,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconFileAnalytics,
  IconRefresh,
  IconSend,
  IconShieldCheck,
  IconUpload,
} from "@tabler/icons-react";

import {AuditReviewSummary,AuditChecklistPanel} from "@/modules/audit/review-panels";
import {FilterPanel} from "@/components/filter-panel";
import type {AuditCompletionReport} from "@/modules/audit/completion";
import { analyzeContaAzulDre } from "@/modules/audit/dre-engine";
import { analyzeAuditMovements, combineAuditAnalyses } from "@/modules/audit/engine";
import { parseContaAzulDre } from "@/modules/audit/parsers/conta-azul-dre-parser";
import { parseContaAzulMovements } from "@/modules/audit/parsers/conta-azul-movements-parser";
import type {
  AuditAnalysisResult,
  AuditFindingDraft,
} from "@/modules/audit/types";

type Bootstrap = {
  currentUser: {
    id: string;
    role: string;
    name?: string | null;
    email: string;
    isTeamLeader: boolean;
    canSupervise: boolean;
  };
  clients: Array<{
    id: string;
    name: string;
    document?: string | null;
    operationLeaderId?: string | null;
    payableResponsibleId?: string | null;
    receivableResponsibleId?: string | null;
    contaAzulConnection?: {
      active: boolean;
      status: string;
    } | null;
  }>;
  operators: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
  }>;
};

type AuditInteraction = {
  createdAt?: string;
  id: string;
  action: string;
  note?: string | null;
  user?: {
    name?: string | null;
    email?: string | null;
  } | null;
};

type SavedFinding = AuditFindingDraft & {
  currentStatus?:{status:string;checkedAt:string;settledAt:string|null};
  id: string;
  flow?: "PAYABLE" | "RECEIVABLE" | "GENERAL";
  status: string;
  operatorId?: string | null;
  supervisorNote?: string | null;
  dueAt?: string | null;
  operator?: {
    name?: string | null;
    email: string;
  } | null;
  interactions?: AuditInteraction[];
};

type SavedAudit = {
  id: string;
  status: string;
  healthScore: number;
  periodStart?: string | null;
  periodEnd?: string | null;
  createdAt: string;
  summary?: AuditOverviewSummary & {source?:string;history?:{start:string;end:string};limitations?:string[];metrics?:AutomaticAnalysis["metrics"]};
  client: {
    id: string;
    name: string;
    payableResponsibleId?: string | null;
    receivableResponsibleId?: string | null;
  };
  findings: SavedFinding[];
  files: Array<{
    id: string;
    type: string;
    name: string;
  }>;
  checklist: Array<{
    id: string;
    category: string;
    title: string;
    description?: string | null;
    mandatory: boolean;
    status: string;
    note?: string | null;
    reviewedById?: string | null;
    reviewedAt?: string | null;
    position: number;
  }>;
  supervisor: unknown;
};

type AssignmentState = {
  finding: SavedFinding;
  operatorId: string | null;
  note: string;
  dueAt: string;
};

type ActionModalState = {
  finding: SavedFinding;
  action: "COMPLETE" | "RETURN" | "DISMISS";
  note: string;
};

type ChecklistReviewState = {
  item: SavedAudit["checklist"][number];
  status: "PENDING" | "COMPLIANT" | "NON_COMPLIANT" | "NOT_APPLICABLE";
  note: string;
  operatorId: string | null;
  dueAt: string;
};

type FindingType =
  | "MISSING_RECURRING"
  | "OVERDUE"
  | "OPEN"
  | "COMPETENCE"
  | "CATEGORY"
  | "DUPLICATE"
  | "VARIATION"
  | "REPORT"
  | "CHECKLIST"
  | "OTHER";

const FINDING_TYPE_LABELS: Record<FindingType, string> = {
  MISSING_RECURRING: "Recorrências ausentes",
  OVERDUE: "Títulos vencidos",
  OPEN: "Títulos em aberto",
  COMPETENCE: "Competência",
  CATEGORY: "Categoria",
  DUPLICATE: "Possíveis duplicidades",
  VARIATION: "Variações mensais",
  REPORT: "Período e saldo do relatório",
  CHECKLIST: "Checklist do líder",
  OTHER: "Outros alertas",
};

function findingType(ruleCode: string): FindingType {
  if (
    ruleCode === "CA_MISSING_RECURRING"
    || ruleCode === "MISSING_RECURRING"
    || ruleCode.startsWith("MISSING_MONTHLY_")
    || ruleCode.startsWith("DRE_MISSING_")
  ) return "MISSING_RECURRING";
  if (ruleCode === "CA_OVERDUE") return "OVERDUE";
  if (ruleCode === "CA_OPEN" || ruleCode.startsWith("CA_CLOSING_PENDING_")) return "OPEN";
  if (ruleCode.startsWith("CA_COMPETENCE")) return "COMPETENCE";
  if (ruleCode.includes("CATEGORY")) return "CATEGORY";
  if (ruleCode.includes("DUPLICATE")) return "DUPLICATE";
  if (ruleCode === "CA_AMOUNT_VARIATION" || ruleCode === "MONTHLY_VARIATION" || ruleCode.startsWith("DRE_VARIATION_")) return "VARIATION";
  if (ruleCode.startsWith("CA_TRANSITORY_") || ruleCode === "REPORT_PERIOD_MISMATCH" || ruleCode === "NEGATIVE_ENDING_BALANCE") return "REPORT";
  if (ruleCode.startsWith("CHECKLIST:")) return "CHECKLIST";
  return "OTHER";
}

function severityColor(value: string) {
  if (value === "CRITICAL") return "red";
  if (value === "WARNING") return "orange";
  return "blue";
}

function severityLabel(value: string) {
  if (value === "CRITICAL") return "Risco crítico";
  if (value === "WARNING") return "Ponto de atenção";
  return "Melhoria";
}

function statusLabel(value: string) {
  const labels: Record<string, string> = {
    IDENTIFIED: "Identificado",
    DISMISSED: "Descartado",
    SENT: "Enviado",
    IN_PROGRESS: "Em andamento",
    PENDING_VALIDATION: "Aguardando check do líder",
    VALIDATED: "Validado",
    RETURNED: "Devolvido",
  };

  return labels[value] || value;
}

function checklistStatusLabel(value: string) {
  const labels: Record<string, string> = {
    PENDING: "Pendente",
    COMPLIANT: "Conforme",
    NON_COMPLIANT: "Não conforme",
    NOT_APPLICABLE: "Não se aplica",
  };

  return labels[value] || value;
}

function formatDate(value?: string | null) {
  if (!value) return "-";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("pt-BR").format(date);
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function currentMonthRange() {
  const today = new Date(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())+"T12:00:00Z");
  const first=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-1,1,12));
  const last=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),0,12));
  return {start:first.toISOString().slice(0,10),end:last.toISOString().slice(0,10)};
}

type AutomaticAnalysis = {
  healthScore: number;
  historyStart: string;
  historyEnd: string;
  metrics: {
    historyItems: number;
    currentItems: number;
    recurringProfiles: number;
    missingRecurring: number;
    overdue: number;
    open: number;
    competenceDivergences: number;
    categoryDivergences: number;
    duplicates: number;
    amountVariations:number;transitoryAccounts:number;nonzeroBalances:number;unavailableBalances:number;
    payableFindings: number;
    receivableFindings: number;
  };
};

export default function AuditClientWorkspace({initialClientId,initialAuditId,activityId,onAuditChange,onBusyChange}:{initialClientId?:string|null;initialAuditId?:string|null;activityId?:string|null;onAuditChange?:(id:string|null)=>void;onBusyChange?:(busy:boolean)=>void}={}) {
  const [openedAuditId,setOpenedAuditId]=useState<string|null>(initialAuditId||null);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [clientId, setClientId] = useState<string | null>(initialClientId||null);
  const [file, setFile] = useState<File | null>(null);
  const [dreFile, setDreFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<AuditAnalysisResult | null>(null);
  const [savedAudit, setSavedAudit] = useState<SavedAudit | null>(null);
  const [audits, setAudits] = useState<SavedAudit[]>([]);
  const [loading, setLoading] = useState(false);
  const [automaticLoading, setAutomaticLoading] = useState(false);
  const [automaticAnalysis, setAutomaticAnalysis] = useState<AutomaticAnalysis | null>(null);
  const [periodStart, setPeriodStart] = useState(() => currentMonthRange().start);
  const [periodEnd, setPeriodEnd] = useState(() => currentMonthRange().end);
  const [assignment, setAssignment] = useState<AssignmentState | null>(null);
  const [actionModal, setActionModal] = useState<ActionModalState | null>(null);
  const [checklistReview, setChecklistReview] = useState<ChecklistReviewState | null>(null);
  const historyMonths=3;
  const variationPercent=25;
  const [finalizeOpened,setFinalizeOpened]=useState(false);
  const [finalNote,setFinalNote]=useState("");
  const [reportBusy,setReportBusy]=useState(false);
  const [completionReport,setCompletionReport]=useState<AuditCompletionReport|null>(null);
  const [findingTypeFilter, setFindingTypeFilter] = useState("ALL");
  const [pilotBusy,setPilotBusy]=useState(false);
  const [workspaceTab,setWorkspaceTab]=useState<string|null>("result");
  const [job,setJob]=useState<AuditJob|null>(null);
  const [jobError,setJobError]=useState("");
  const [statementRequested,setStatementRequested]=useState(false);
  const [importOpened,setImportOpened]=useState(false);
  const importRoot=useRef<HTMLDivElement>(null);
  function openStatementImport(){setImportOpened(true);requestAnimationFrame(()=>importRoot.current?.scrollIntoView({behavior:"smooth",block:"start"}));}
  const jobActive=!!job&&["QUEUED","RUNNING"].includes(job.status);
  useEffect(()=>{
   if(!job?.id||!["QUEUED","RUNNING"].includes(job.status))return;
   const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
   const poll=async()=>{try{
    const response=await fetch(`/api/audit/jobs?id=${encodeURIComponent(job.id)}`,{cache:"no-store",signal:controller.signal});const payload=await response.json();if(!response.ok)throw Error(payload.error||"Não foi possível acompanhar a análise.");
    if(controller.signal.aborted)return;setJobError("");
    const item=payload.job?.items?.[0];
    if(item?.auditId&&item.status==="READY_REVIEW"){
     const result=await fetch(`/api/audit/${encodeURIComponent(item.auditId)}`,{cache:"no-store",signal:controller.signal}),body=await result.json();if(!result.ok)throw Error(body.error);if(controller.signal.aborted)return;
     setSavedAudit(body.audit);setOpenedAuditId(item.auditId);setAnalysis(null);setAutomaticAnalysis(null);setWorkspaceTab("result");onAuditChange?.(item.auditId);window.history.replaceState(null,"",`?audit=${encodeURIComponent(item.auditId)}`);
    }
    // Changing a terminal job status cleans up this effect. Load its result first,
    // otherwise cleanup aborts the detail request and leaves the previous audit visible.
    setJob(payload.job);
    if(["QUEUED","RUNNING"].includes(payload.job?.status))timer=setTimeout(poll,5000);
   }catch(error){if(!controller.signal.aborted){setJobError(error instanceof Error?error.message:"Falha ao acompanhar a análise.");timer=setTimeout(poll,10000);}}};
   timer=setTimeout(poll,1500);return()=>{controller.abort();clearTimeout(timer);};
  },[job?.id,job?.status,onAuditChange]);
  useEffect(()=>{
   if(!clientId||!bootstrap?.currentUser.canSupervise)return;const controller=new AbortController();
   void fetch(`/api/audit/jobs?clientId=${encodeURIComponent(clientId)}`,{cache:"no-store",signal:controller.signal}).then(r=>r.ok?r.json():null).then(payload=>{if(!controller.signal.aborted&&payload?.job&&["QUEUED","RUNNING","PAUSED_BUDGET","PARTIAL"].includes(payload.job.status))setJob(payload.job);}).catch(()=>undefined);
   return()=>controller.abort();
  },[clientId,bootstrap?.currentUser.canSupervise]);
  async function resumeJob(){if(!job)return;const response=await fetch(`/api/audit/batches/${job.id}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"RETRY"})});const payload=await response.json();if(!response.ok){setJobError(payload.error||"Não foi possível retomar.");return;}setJob({...job,status:"QUEUED"});}

  useEffect(()=>{onBusyChange?.(loading||automaticLoading||reportBusy||pilotBusy);return()=>onBusyChange?.(false);},[loading,automaticLoading,reportBusy,pilotBusy,onBusyChange]);

  const isSupervisor = Boolean(bootstrap?.currentUser.canSupervise);

  const selectedClient = useMemo(
    () => bootstrap?.clients.find((client) => client.id === clientId) ?? null,
    [bootstrap?.clients, clientId],
  );

  async function load(overrideAuditId=openedAuditId) {
    const [bootResponse, auditsResponse] = await Promise.all([
      fetch("/api/audit/bootstrap", { cache: "no-store" }),
      fetch("/api/audit", { cache: "no-store" }),
    ]);

    const boot = await bootResponse.json();
    const auditPayload = await auditsResponse.json();

    if (!bootResponse.ok) {
      throw new Error(boot.error || "Não foi possível carregar a auditoria.");
    }

    if (!auditsResponse.ok) {
      throw new Error(
        auditPayload.error || "Não foi possível carregar as auditorias.",
      );
    }

    setBootstrap(boot);
    setAudits(auditPayload.audits || []);
    const auditId=initialAuditId===undefined?new URLSearchParams(window.location.search).get("audit"):overrideAuditId;
    if(auditId&&boot.currentUser.canSupervise){const response=await fetch(`/api/audit/${encodeURIComponent(auditId)}`,{cache:"no-store"});const payload=await response.json();if(!response.ok)throw new Error(payload.error);setSavedAudit(payload.audit);
      setClientId(payload.audit.client.id);
      if(payload.audit.periodStart)setPeriodStart(payload.audit.periodStart.slice(0,10));
      if(payload.audit.periodEnd)setPeriodEnd(payload.audit.periodEnd.slice(0,10));
      const summary=payload.audit.summary;if(summary?.source==="CONTA_AZUL_API"&&summary.history&&summary.metrics)setAutomaticAnalysis({healthScore:payload.audit.healthScore,historyStart:summary.history.start,historyEnd:summary.history.end,metrics:summary.metrics});
    }

  }

  // Each workspace instance is keyed by the selected audit/client. Later loads follow mutations.
  useEffect(() => {
    const loadTimer = window.setTimeout(() => {
      load().catch((error) => {
        notifications.show({
          color: "red",
          title: "Auditoria",
          message:
            error instanceof Error
              ? error.message
              : "Não foi possível carregar o módulo.",
        });
      });

    }, 0);

    return () => window.clearTimeout(loadTimer);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Only bootstrap this keyed workspace once.
  }, []);

  const [statementPreview,setStatementPreview]=useState<(ReturnType<typeof statementControl>&{clientId:string;start:string;end:string;fileName:string;sourceRows:number})|null>(null);
  const [statementAccepted,setStatementAccepted]=useState(false);
  async function runAnalysis(confirmed=false) {
    if (!clientId || !file) return;

    setLoading(true);
    setFindingTypeFilter("ALL");

    try {
      const sourceMovements = await parseContaAzulMovements(file);
      const start=periodStart,end=periodEnd;
      const previousStart=new Date(Date.UTC(Number(start.slice(0,4)),Number(start.slice(5,7))-2,1,12)).toISOString().slice(0,10);
      const movements=sourceMovements.filter(row=>row.date>=start&&row.date<=end);
      const historyMovements=sourceMovements.filter(row=>row.date>=previousStart&&row.date<start);
      if(!movements.length)throw Error("O extrato não tem movimentos no período selecionado.");
      const control=statementControl(movements,historyMovements);
      const preview={...control,clientId,start,end,fileName:file.name,sourceRows:sourceMovements.length};
      if(!confirmed){setStatementAccepted(false);setStatementPreview(preview);return;}
      if(!statementAccepted||JSON.stringify(preview)!==JSON.stringify(statementPreview))throw Error("O cliente, arquivo ou período mudou. Confira o extrato novamente antes de iniciar.");
      const movementAnalysis = analyzeAuditMovements(movements);
      const dreAnalysis = dreFile
        ? analyzeContaAzulDre(await parseContaAzulDre(dreFile))
        : null;
      const result = combineAuditAnalyses(movementAnalysis, dreAnalysis);

      setAnalysis(result);

      const response = await fetch("/api/audit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientId,
          activityId:clientId===initialClientId?activityId:undefined,
          findings: result.findings,
          movements,
          historyMovements,
          statementConfirmed:true,
          statementControl:control,
          dre:dreAnalysis?{rows:dreAnalysis.rows,months:dreAnalysis.months,company:dreAnalysis.company}:null,
          healthScore: result.healthScore,
          totalChecks: result.totalChecks,
          passedChecks: result.passedChecks,
          periodStart: start,
          periodEnd: end,
          metrics: result.metrics,
          referenceLabel: [
            ...new Set([
              ...result.metrics.months,
              ...(result.metrics.dreMonths ?? []),
            ]),
          ].sort().join(" → "),
          files: [
            {
              type: "MOVEMENTS",
              name: file.name,
              size: file.size,
              mimeType: file.type,
            },
            ...(dreFile ? [{
              type: "DRE",
              name: dreFile.name,
              size: dreFile.size,
              mimeType: dreFile.type,
              parsedSummary: dreAnalysis?.metrics,
            }] : []),
          ],
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          payload.error || "Não foi possível salvar a auditoria.",
        );
      }

      setJob(payload.job);setWorkspaceTab("result");
      setStatementPreview(null);setStatementRequested(false);
      setAnalysis(null);setSavedAudit(payload.audit);
      setOpenedAuditId(payload.audit.id);onAuditChange?.(payload.audit.id);

      notifications.show({
        color: "green",
        title: "Base recebida; IA em processamento",
        message:
          `${result.movements.length} lançamentos e `
          + `${result.metrics.dreCategoryCount ?? 0} linhas da DRE analisados. `
          + `${result.findings.length} ponto(s) identificado(s).`,
      });

      await load(payload.audit.id);
    } catch (error) {
      notifications.show({
        color: "red",
        title: "Falha na auditoria",
        message: error instanceof Error ? error.message : "Erro inesperado.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function runContaAzulAnalysis(synchronize=false) {
    if (!clientId || !periodStart || !periodEnd) return;
    setAutomaticLoading(true);setJobError("");setStatementRequested(false);
    try {
      const response=await fetch("/api/audit/jobs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId,periodStart,periodEnd,historyMonths,variationPercent,synchronize,requestKey:crypto.randomUUID(),activityId:clientId===initialClientId?activityId:undefined})});
      const payload=await response.json();if(payload.code==="STATEMENT_REQUIRED"){setStatementRequested(true);openStatementImport();return;}if(!response.ok)throw Error(payload.error||"Não foi possível iniciar.");
      setJob(payload.job);setWorkspaceTab("result");
      notifications.show({color:"blue",title:synchronize?"Sincronização iniciada":"Auditoria com IA iniciada",message:synchronize?"A coleta continuará em segundo plano. Você pode acompanhar o andamento aqui.":"A IA analisará todos os segmentos da base antes da revisão do gestor."});
    }catch(error){notifications.show({color:"red",title:"Auditoria",message:error instanceof Error?error.message:"Falha ao iniciar."});}finally{setAutomaticLoading(false);}
  }

  async function loadCompletionReport(){
    if(!currentAudit)return;setReportBusy(true);
    try{const response=await fetch(`/api/audit/${currentAudit.id}/report`);const payload=await response.json();if(!response.ok)throw new Error(payload.error);setCompletionReport(payload.report);}catch(error){notifications.show({color:"red",title:"Relatório",message:error instanceof Error?error.message:"Não foi possível abrir."});}finally{setReportBusy(false);}
  }
  async function finishAudit(){
    if(!currentAudit)return;setReportBusy(true);
    try{const response=await fetch(`/api/audit/${currentAudit.id}/complete`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({note:finalNote})});const payload=await response.json();if(!response.ok)throw new Error(payload.error);setCompletionReport(payload.report);setFinalizeOpened(false);setSavedAudit({...currentAudit,status:"COMPLETED"});await load();onAuditChange?.(openedAuditId);}catch(error){notifications.show({color:"red",title:"Finalização da auditoria",message:error instanceof Error?error.message:"Não foi possível finalizar."});}finally{setReportBusy(false);}
  }
  async function downloadReport(){if(!completionReport)return;const {createAuditReportPdf}=await import("@/modules/audit/report-pdf");createAuditReportPdf(completionReport).save(`auditoria-${completionReport.auditId}.pdf`);}

  async function findingAction(
    id: string,
    action: string,
    body: Record<string, unknown> = {},
  ) {
    const response = await fetch(`/api/audit/findings/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action,
        ...body,
      }),
    });

    const payload = await response.json();

    if (!response.ok) {
      throw new Error(
        payload.error || "Não foi possível atualizar o apontamento.",
      );
    }

    await load();onAuditChange?.(openedAuditId);

    if (savedAudit) {
      const refreshResponse = await fetch("/api/audit", {
        cache: "no-store",
      });
      const refreshPayload = await refreshResponse.json();
      const refreshed = refreshPayload.audits?.find(
        (item: SavedAudit) => item.id === savedAudit.id,
      );

      if (refreshed) {
        setSavedAudit(refreshed);
      }
    }
  }

  async function checklistAction(
    id: string,
    body: {
      status: ChecklistReviewState["status"];
      note?: string;
      operatorId?: string | null;
      dueAt?: string | null;
    },
  ) {
    const response = await fetch(`/api/audit/checklist/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const payload = await response.json();

    if (!response.ok) {
      throw new Error(
        payload.error || "Não foi possível salvar a revisão do checklist.",
      );
    }

    await load();onAuditChange?.(openedAuditId);

    if (savedAudit) {
      const refreshResponse = await fetch("/api/audit", {
        cache: "no-store",
      });
      const refreshPayload = await refreshResponse.json();

      const refreshed = refreshPayload.audits?.find(
        (item: SavedAudit) => item.id === savedAudit.id,
      );

      if (refreshed) {
        setSavedAudit(refreshed);
      }
    }

    notifications.show({
      color: body.status === "NON_COMPLIANT" ? "orange" : "green",
      title:
        body.status === "NON_COMPLIANT"
          ? "Correção direcionada"
          : "Checklist atualizado",
      message:
        body.status === "NON_COMPLIANT"
          ? "A não conformidade foi registrada e enviada ao operador."
          : "A revisão do líder foi salva.",
    });
  }

  function startNewAudit() {
    setClientId(initialClientId||clientId);
    setOpenedAuditId(null);onAuditChange?.(null);
    setFile(null);
    setDreFile(null);
    setAnalysis(null);
    setAutomaticAnalysis(null);
    const range = currentMonthRange();
    setPeriodStart(range.start);
    setPeriodEnd(range.end);
    setSavedAudit(null);
    window.history.replaceState(null,"",window.location.pathname);
    setAssignment(null);
    setActionModal(null);
    setChecklistReview(null);
    setFindingTypeFilter("ALL");
  }

  function openChecklistReview(
    item: SavedAudit["checklist"][number],
    audit: SavedAudit,
  ) {
    const relatedFinding = audit.findings.find(
      (finding) => finding.ruleCode === `CHECKLIST:${item.id}`,
    );

    setChecklistReview({
      item,
      status: (item.status || "PENDING") as ChecklistReviewState["status"],
      note:
        item.note ||
        relatedFinding?.supervisorNote ||
        "",
      operatorId: relatedFinding?.operatorId || null,
      dueAt: relatedFinding?.dueAt
        ? relatedFinding.dueAt.slice(0, 10)
        : "",
    });
  }

  const currentAudit = savedAudit;

  const filteredFindings = useMemo(() => {
    if (!currentAudit) return [];
    if (findingTypeFilter === "ALL") return currentAudit.findings;
    return currentAudit.findings.filter((finding) => (
      findingType(finding.ruleCode) === findingTypeFilter
    ));
  }, [currentAudit, findingTypeFilter]);

  const findingTypeOptions = useMemo(() => {
    const counts = new Map<FindingType, number>();
    currentAudit?.findings.forEach((finding) => {
      const type = findingType(finding.ruleCode);
      counts.set(type, (counts.get(type) ?? 0) + 1);
    });
    return [
      { value: "ALL", label: `Todos os alertas (${currentAudit?.findings.length ?? 0})` },
      ...Object.entries(FINDING_TYPE_LABELS).flatMap(([value, label]) => {
        const count = counts.get(value as FindingType) ?? 0;
        return count ? [{ value, label: `${label} (${count})` }] : [];
      }),
    ];
  }, [currentAudit]);

  if (!bootstrap) {
    return (
      <FortunoLoading variant="page" label="Carregando módulo de auditoria"/>
    );
  }

  if (!isSupervisor) {
    return (
      <Stack gap="lg">
        <div>
          <Text size="xs" fw={800} c="blue" tt="uppercase" lts={1}>
            Auditoria
          </Text>
          <Title order={2}>Pendências de Auditoria</Title>
          <Button component={Link} href="/auditoria/minhas" variant="light" mt="sm">
            Abrir Minhas Auditorias
          </Button>
        </div>

        {audits.length === 0 ? (
          <Alert color="blue">
            Você não possui apontamentos de auditoria atribuídos.
          </Alert>
        ) : (
          <SimpleGrid cols={{base:1,md:2,xl:3}} style={{alignItems:"start"}}>{operatorClientGroups(audits).map(group=>({...group.audits[0],id:group.client.id,findings:group.findings})).map((audit) => (
            <Paper key={audit.id} withBorder radius="lg" p="lg">
              <Group justify="space-between" mb="md">
                <div>
                  <Title order={4}>{audit.client.name}</Title>
                  <Text size="sm" c="dimmed">
                    Auditoria de {formatDate(audit.createdAt)}
                  </Text>
                </div>

                <Badge variant="light">
                  {
                    audit.findings.filter(
                      (finding) =>
                        !["VALIDATED", "DISMISSED"].includes(finding.status),
                    ).length
                  }{" "}
                  pendentes
                </Badge>
              </Group>

              <Accordion variant="separated">
                {audit.findings.map((finding) => (
                  <Accordion.Item key={finding.id} value={finding.id}>
                    <Accordion.Control
                      icon={
                        <ThemeIcon
                          color={severityColor(finding.severity)}
                          variant="light"
                        >
                          <IconAlertTriangle size={16} />
                        </ThemeIcon>
                      }
                    >
                      <Group justify="space-between" pr="md">
                        <div>
                          <Text fw={700}>{finding.title}</Text>
                          <Text size="xs" c="dimmed">
                            {finding.subject ||
                              finding.category ||
                              "Apontamento"}
                          </Text>
                        </div>

                        <Badge
                          color={
                            finding.status === "VALIDATED"
                              ? "green"
                              : finding.status === "PENDING_VALIDATION"
                                ? "yellow"
                                : "blue"
                          }
                          variant="light"
                        >
                          {statusLabel(finding.status)}
                        </Badge>
                      </Group>
                    </Accordion.Control>

                    <Accordion.Panel>
                      <Stack gap="sm">
                        <Text size="sm">{finding.description}</Text>
                        {finding.currentStatus&&<Alert color={finding.currentStatus.status==="SETTLED"?"teal":"gray"} mt="xs" title="Situação posterior ao fechamento"><Text size="sm">Consulta de {finding.currentStatus.checkedAt.slice(0,10)}: {finding.currentStatus.status==="SETTLED"?`quitação informada${finding.currentStatus.settledAt?" em "+finding.currentStatus.settledAt:""}`:finding.currentStatus.status==="OPEN"?"continua em aberto":"não confirmada; conferir no CA"}. A situação histórica do período auditado foi preservada.</Text></Alert>}
                        <AuditFindingSuggestion finding={finding}/>

                        {finding.supervisorNote && (
                          <Alert color="blue" title="Orientação do líder">
                            {finding.supervisorNote}
                          </Alert>
                        )}

                        <Group>
                          {["SENT", "RETURNED"].includes(finding.status) && (
                            <Button
                              size="xs"
                              onClick={() =>
                                findingAction(finding.id, "START")
                              }
                            >
                              {finding.status === "RETURNED"
                                ? "Retomar correção"
                                : "Iniciar correção"}
                            </Button>
                          )}

                          {finding.status === "IN_PROGRESS" && (
                            <Button
                              size="xs"
                              color="green"
                              onClick={() =>
                                setActionModal({
                                  finding,
                                  action: "COMPLETE",
                                  note: "",
                                })
                              }
                            >
                              Concluir e enviar para o líder
                            </Button>
                          )}
                        </Group>

                        {(finding.interactions?.length ?? 0) > 0 && (
                          <Stack gap={4}>
                            <Text size="xs" fw={700}>
                              Histórico
                            </Text>

                            {(finding.interactions ?? []).map((interaction) => (
                              <Text
                                key={interaction.id}
                                size="xs"
                                c="dimmed"
                              >
                                {interaction.user?.name ||
                                  interaction.user?.email ||
                                  "Usuário"}
                                : {interaction.action}
                                {interaction.note
                                  ? ` — ${interaction.note}`
                                  : ""}
                              </Text>
                            ))}
                          </Stack>
                        )}
                      </Stack>
                    </Accordion.Panel>
                  </Accordion.Item>
                ))}
              </Accordion>
            </Paper>
          ))}</SimpleGrid>
        )}

        <Modal
          opened={!!actionModal}
          onClose={() => setActionModal(null)}
          title="Devolutiva da correção"
          centered
        >
          {actionModal && (
            <Stack>
              <Textarea
                label="O que foi feito?"
                required
                minRows={4}
                value={actionModal.note}
                onChange={(event) =>
                  setActionModal({
                    ...actionModal,
                    note: event.currentTarget.value,
                  })
                }
              />

              <Button
                disabled={!actionModal.note.trim()}
                onClick={async () => {
                  await findingAction(
                    actionModal.finding.id,
                    actionModal.action,
                    { note: actionModal.note },
                  );
                  setActionModal(null);
                }}
              >
                Enviar para o líder
              </Button>
            </Stack>
          )}
        </Modal>
      </Stack>
    );
  }

  return (
    <Stack gap="lg" className={styles.workspace}>
      <Group justify="space-between" align="flex-start">
        <div>
          <Text size="xs" fw={700} c="blue" tt="uppercase" lts={1}>
            Auditoria do cliente
          </Text>
          <Title order={3}>{currentAudit?.client.name||selectedClient?.name||"Iniciar auditoria"}</Title>
        </div>

        <Group>
          <Button component={Link} href="/auditoria/andamento" variant="default">
            Check das auditorias
          </Button>
          <Button
          variant="light"
          leftSection={<IconRefresh size={16} />}
          disabled={pilotBusy}
          onClick={startNewAudit}
        >
          Nova auditoria
        </Button>
        </Group>
      </Group>

      {isSupervisor&&<Group justify="space-between"><Text size="xs" c="dimmed">Coleta direta do Conta Azul por data efetiva: baixas, parcelas em aberto e transferências. Sincronize para preparar a base e os saldos antes de auditar.</Text><Button variant="light" leftSection={<IconRefresh size={16}/>} disabled={!clientId||jobActive||pilotBusy||loading} loading={automaticLoading} onClick={()=>void runContaAzulAnalysis(true)}>Sincronizar agora</Button></Group>}
      <ClosingPendingPanel summary={job?.mode==="WARM"&&job.items?.[0]?.closingPending?{closingPending:job.items[0].closingPending}:currentAudit?.summary||{closingPending:job?.items?.[0]?.closingPending}}/>
      <AuditJobNotice job={job} statementRequested={statementRequested} error={jobError} onImport={openStatementImport} onResume={()=>void resumeJob()}/>
      <details className={styles.setup} open={!currentAudit||importOpened}><summary>{currentAudit?"Nova leitura e critérios da análise":"Iniciar a leitura dos dados"}</summary><div className={styles.setupContent}>
      <Paper withBorder radius="lg" p="lg">
        <Group justify="space-between" align="flex-start" mb="md">
          <div>
            <Text fw={800}>Análise do Extrato de Movimentações</Text>
            <Text size="sm" c="dimmed">
              A conexão busca as movimentações do período e o mês anterior, conferindo a paginação e as baixas. A importação do relatório é opcional, para apoio ou conferência.
            </Text>
          </div>
          <Badge
            color={selectedClient?.contaAzulConnection?.active
              && selectedClient.contaAzulConnection.status === "CONNECTED"
              ? "green"
              : "gray"}
            variant="light"
          >
            {selectedClient?.contaAzulConnection?.active
              && selectedClient.contaAzulConnection.status === "CONNECTED"
              ? "Conta Azul conectado"
              : "Selecione um cliente conectado"}
          </Badge>
        </Group>

        <SimpleGrid cols={{ base: 1, md: 4 }}>
          <Select
            label="Cliente"
            placeholder="Selecione o cliente"
            searchable
            required
            data={bootstrap.clients.map((client) => ({ value: client.id, label: client.name }))}
            value={clientId}
            onChange={value=>{setClientId(value);setJob(null);setStatementRequested(false);}}
          />
          <TextInput
            type="date"
            label="Início do período"
            required
            value={periodStart}
            onChange={(event) => setPeriodStart(event.currentTarget.value)}
          />
          <TextInput
            type="date"
            label="Fim do período"
            required
            value={periodEnd}
            onChange={(event) => setPeriodEnd(event.currentTarget.value)}
          />
          <Button
            mt={25}
            loading={automaticLoading}
            disabled={!clientId || !periodStart || !periodEnd || automaticLoading || pilotBusy || jobActive}
            leftSection={<IconFileAnalytics size={18} />}
            onClick={()=>void runContaAzulAnalysis()}
          >
            Auditar com IA
          </Button>
        </SimpleGrid>

        {["MASTER","ADMIN"].includes(bootstrap.currentUser.role)&&clientId&&<Button component="a" mt="sm" size="xs" variant="subtle" href={`/api/audit/source-check?clientId=${encodeURIComponent(clientId)}&start=${encodeURIComponent(periodStart)}&end=${encodeURIComponent(periodEnd)}`}>Conferir coleta direta do CA · sem IA</Button>}
        <div style={{marginTop:12}}><FilterPanel title="Critérios da comparação">

          <Text size="sm" c="dimmed" mt="sm">Somente linhas do extrato no período selecionado geram ajustes. O mês imediatamente anterior serve para comparar o mesmo pagamento. Competência é sugerida apenas quando sustentada pelos registros; não há regra genérica de antiguidade. Saldo zero somente para adquirentes, cartões e contas transitórias.</Text>
        <Alert color="blue" mt="md" icon={<IconShieldCheck size={18} />}>
          Somente categoria A IDENTIFICAR gera pendência de identificação. A comparação exige correspondência única com o mesmo pagamento do mês anterior. Não serão criados alertas genéricos sobre sócios, contratos de parcelamento ou antiguidade de competência.
        </Alert>
        </FilterPanel></div>

        {automaticAnalysis && (
          <SimpleGrid cols={{ base: 2, md: 6 }} mt="md">
            <Metric title="Saúde" value={`${automaticAnalysis.healthScore}%`} color={automaticAnalysis.healthScore >= 80 ? "green" : automaticAnalysis.healthScore >= 60 ? "orange" : "red"} />
            <Metric title="Padrões aprendidos" value={automaticAnalysis.metrics.recurringProfiles} color="blue" />
            <Metric title="Recorrências ausentes" value={automaticAnalysis.metrics.missingRecurring} color="orange" />
            <Metric title="Vencidos" value={automaticAnalysis.metrics.overdue} color="red" />
            <Metric title="Em aberto" value={automaticAnalysis.metrics.open} color="yellow" />
            <Metric title="Competências" value={automaticAnalysis.metrics.competenceDivergences} color="violet" />
            <Metric title="Categorias diferentes" value={automaticAnalysis.metrics.categoryDivergences??"—"} color="orange"/>
            <Metric title="Valores discrepantes" value={automaticAnalysis.metrics.amountVariations??"—"} color="orange"/>
            <Metric title="Saldos não zerados" value={automaticAnalysis.metrics.nonzeroBalances??"—"} color="red"/>
            <Metric title="Saldos a conferir" value={automaticAnalysis.metrics.unavailableBalances??"—"} color="orange"/>
            <Text size="xs" c="dimmed">Histórico: {automaticAnalysis.historyStart} a {automaticAnalysis.historyEnd}</Text>
          </SimpleGrid>
        )}
      </Paper>

      <Paper withBorder radius="lg" p="lg">
        <div ref={importRoot}><FilterPanel title="Auditoria pelo Extrato de Movimentações" opened={importOpened} onOpenedChange={setImportOpened}>
        <SimpleGrid cols={{ base: 1, md: 4 }}>
          <Select
            label="Cliente"
            placeholder="Selecione o cliente"
            searchable
            required
            data={bootstrap.clients.map((client) => ({
              value: client.id,
              label: client.name,
            }))}
            value={clientId}
            onChange={setClientId}
          />

          <div>
            <Text size="sm" fw={600} mb={6}>
              Extrato de Movimentações *
            </Text>

            <ImportFileDropzone label="Adicionar extrato de movimentações da auditoria" accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" formatsLabel="XLS, XLSX, CSV ou PDF" disabled={loading||pilotBusy} hint="Arraste a exportação do Extrato de Movimentações aqui" onFiles={files=>setFile(files[0])}>{selectFiles=><FileButton onChange={selectFiles} accept=".pdf,.xls,.xlsx,.csv">
              {(props) => (
                <Button
                  {...props}
                  fullWidth
                  variant="default"
                  leftSection={<IconUpload size={16} />}
                >
                  {file ? file.name : "Selecionar extrato"}
                </Button>
              )}
            </FileButton>}</ImportFileDropzone>
          </div>

          <div>
            <Text size="sm" fw={600} mb={6}>
              DRE Gerencial
            </Text>

            <ImportFileDropzone label="Adicionar DRE da auditoria" accept=".pdf,application/pdf" formatsLabel="PDF" disabled={loading||pilotBusy} hint="Arraste o PDF aqui" onFiles={files=>setDreFile(files[0])}>{selectFiles=><FileButton onChange={selectFiles} accept=".pdf">
              {(props) => (
                <Button
                  {...props}
                  fullWidth
                  variant="default"
                  leftSection={<IconUpload size={16} />}
                >
                  {dreFile ? dreFile.name : "Selecionar PDF"}
                </Button>
              )}
            </FileButton>}</ImportFileDropzone>
            <Text size="xs" c="dimmed" mt={4}>
              Opcional, apenas como documento de apoio. O extrato é a base da análise.
            </Text>
          </div>

          <Button
            mt={25}
            disabled={!clientId || !file || pilotBusy || jobActive}
            loading={loading}
            onClick={()=>void runAnalysis()}
            leftSection={<IconFileAnalytics size={18} />}
          >
            Executar auditoria
          </Button>
        </SimpleGrid>

        <Text size="xs" c="dimmed" mt="sm">Exporte em Financeiro → Extrato de movimentações. Inclua o período auditado e o mês anterior; confira cliente, quantidade e totais antes de confirmar.</Text>
        </FilterPanel></div>
      </Paper>

      </div></details>
      <Modal opened={finalizeOpened} onClose={()=>setFinalizeOpened(false)} title="Finalizar auditoria" centered><Stack><Text size="sm">O relatório registrará as correções, validações, justificativas e o checklist. Após finalizar, esses registros ficam fechados para edição.</Text><Textarea label="Observações finais do gestor" value={finalNote} onChange={event=>setFinalNote(event.currentTarget.value)} autosize minRows={3} maxLength={10000}/><Button loading={reportBusy} onClick={()=>void finishAudit()}>Finalizar e gerar relatório</Button></Stack></Modal>
      <Modal opened={!!completionReport} onClose={()=>setCompletionReport(null)} title="Relatório final da auditoria" size="xl"><Stack>{completionReport&&<><Group justify="space-between"><div><Text fw={700}>{completionReport.client}</Text><Text size="sm">{completionReport.periodStart} a {completionReport.periodEnd}</Text></div><Button onClick={()=>void downloadReport()}>Baixar PDF</Button></Group><Text size="sm">Finalizado por {completionReport.completedBy} · {new Date(completionReport.completedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</Text><Text style={{whiteSpace:"pre-wrap"}}>{completionReport.note||"Sem observações finais."}</Text><Text size="sm" c="dimmed">{completionReport.criteria}</Text>{completionReport.limitations.map((line,index)=><Text key={index} size="xs" c="dimmed">{line}</Text>)}{["VALIDATED","DISMISSED"].map(status=><Stack key={status} gap="xs"><Title order={4}>{status==="VALIDATED"?"Ajustes validados":"Pontos descartados / justificados"}</Title>{completionReport.findings.filter(finding=>finding.status===status).map((finding,index)=><Paper key={index} withBorder p="sm"><Text fw={700}>{finding.title}</Text><Text size="sm">Responsável: {finding.operator}</Text><Text size="sm">{finding.description}</Text>{finding.history.filter(item=>item.note).map((item,i)=><Text key={i} size="sm" style={{whiteSpace:"pre-wrap"}}>{item.actor}: {item.note}</Text>)}</Paper>)}</Stack>)}<Title order={4}>Checklist revisado</Title>{completionReport.checklist.map((item,index)=><Text key={index} size="sm">{item.title} · {checklistStatusLabel(item.status)} · {item.reviewedBy}{item.note?` — ${item.note}`:""}</Text>)}</>}</Stack></Modal>
      {currentAudit && (
        <Tabs value={workspaceTab} onChange={setWorkspaceTab} keepMounted={false}><Tabs.List><Tabs.Tab value="result">Resultado e saldos</Tabs.Tab><Tabs.Tab value="findings">Apontamentos</Tabs.Tab><Tabs.Tab value="checklist">Checklist</Tabs.Tab><Tabs.Tab value="base">Base e documentos</Tabs.Tab><Tabs.Tab value="history">Histórico</Tabs.Tab></Tabs.List><Tabs.Panel value="result" pt="md"><AuditResultOverview client={currentAudit.client.name} from={currentAudit.periodStart} to={currentAudit.periodEnd} status={currentAudit.status} summary={currentAudit.summary} findings={currentAudit.findings} onReview={()=>setWorkspaceTab("findings")}/></Tabs.Panel><Tabs.Panel value="findings" pt="md"><div className={styles.reviewLayout}>

          <Paper withBorder radius="lg" p="lg">
            <Group justify="space-between" align="flex-end" mb="md">
              <div>
                <Text fw={800}>Apontamentos para revisão</Text>
                <Text size="xs" c="dimmed">
                  Revise os achados antes de enviar para correção.
                </Text>
              </div>
              <Group align="flex-end" gap="sm">
                <Select
                  label="Filtrar por tipo de alerta"
                  data={findingTypeOptions}
                  value={findingTypeFilter}
                  onChange={(value) => setFindingTypeFilter(value || "ALL")}
                  allowDeselect={false}
                  w={250}
                />
                <Badge variant="light" mb={8}>
                  {filteredFindings.length}/{currentAudit.findings.length}
                </Badge>
              </Group>
            </Group>

            {isSupervisor && currentAudit.status!=="COMPLETED" && <Stack mb={16}><AuditBulkReview key={"review:"+currentAudit.id+":"+findingTypeFilter} findings={filteredFindings} onChanged={async()=>{await load(currentAudit.id);onAuditChange?.(currentAudit.id);}}/><AuditBulkAssignment key={currentAudit.id+":"+findingTypeFilter} findings={filteredFindings} operators={bootstrap?.operators||[]} onChanged={async()=>{await load(currentAudit.id);onAuditChange?.(currentAudit.id);}}/></Stack>}
            <Stack gap="sm">
              {currentAudit.findings.length === 0 ? (
                <Alert color="green" icon={<IconShieldCheck size={18} />}>
                  Nenhum ponto de auditoria foi identificado pelas regras
                  atuais.
                </Alert>
              ) : filteredFindings.length === 0 ? (
                <Alert color="blue" icon={<IconShieldCheck size={18} />}>
                  Nenhum alerta deste tipo foi identificado.
                </Alert>
              ) : (
                [...filteredFindings]
                  .sort((left, right) => {
                    const order = { PAYABLE: 0, RECEIVABLE: 1, GENERAL: 2 };
                    return order[left.flow || "GENERAL"] - order[right.flow || "GENERAL"];
                  })
                  .map((finding, index, sorted) => {
                    const flow = finding.flow || "GENERAL";
                    const previousFlow = index ? sorted[index - 1].flow || "GENERAL" : null;
                    const defaultOperatorId = flow === "PAYABLE"
                      ? currentAudit.client.payableResponsibleId
                      : flow === "RECEIVABLE"
                        ? currentAudit.client.receivableResponsibleId
                        : null;
                    return (
                  <Stack key={finding.id} gap="xs">
                    {flow !== previousFlow && (
                      <Group justify="space-between" mt={index ? "md" : 0}>
                        <Text fw={800} c={flow === "PAYABLE" ? "orange" : flow === "RECEIVABLE" ? "green" : "gray"}>
                          {flow === "PAYABLE" ? "Contas a Pagar" : flow === "RECEIVABLE" ? "Contas a Receber" : "Validações gerais"}
                        </Text>
                        <Badge variant="light" color={flow === "PAYABLE" ? "orange" : flow === "RECEIVABLE" ? "green" : "gray"}>
                          {sorted.filter((item) => (item.flow || "GENERAL") === flow).length}
                        </Badge>
                      </Group>
                    )}
                  <Card withBorder radius="md" p="md">
                    <Group justify="space-between" align="flex-start">
                      <div style={{ flex: 1 }}>
                        <Group gap="xs">
                          {flow !== "GENERAL" && (
                            <Badge color={flow === "PAYABLE" ? "orange" : "green"} variant="dot">
                              {flow === "PAYABLE" ? "A pagar" : "A receber"}
                            </Badge>
                          )}
                          <Badge
                            color={severityColor(finding.severity)}
                            variant="light"
                          >
                            {severityLabel(finding.severity)}
                          </Badge>
                          <Badge variant="outline" color="gray">
                            {statusLabel(finding.status)}
                          </Badge>
                        </Group>

                        <Text fw={700} mt="xs">
                          {finding.title}
                        </Text>
                        <Text size="sm" c="dimmed" mt={4}>
                          {finding.description}
                        </Text>
                        <AuditFindingSuggestion finding={finding}/>

                        {Array.isArray(finding.evidence) && (
                          <Stack gap={2} mt="sm">
                            {finding.evidence.map((evidence, index) => (
                              <Text
                                key={`${finding.id}-evidence-${index}`}
                                size="xs"
                              >
                                <b>{evidence.label}:</b> {evidence.value}
                              </Text>
                            ))}
                          </Stack>
                        )}

                        {finding.supervisorNote && (
                          <Alert
                            mt="sm"
                            color="blue"
                            title="Orientação enviada"
                          >
                            {finding.supervisorNote}
                          </Alert>
                        )}
                      </div>
                    </Group>

                    <Group mt="md" style={currentAudit.status==="COMPLETED"?{display:"none"}:undefined}>
                      {bootstrap.currentUser.role === "MASTER" && finding.operatorId && ["SENT", "IN_PROGRESS", "RETURNED"].includes(finding.status) && (
                        <Button size="xs" color="green" onClick={() => setActionModal({ finding, action: "COMPLETE", note: "" })}>Feito</Button>
                      )}
                      {finding.status === "IDENTIFIED" && (
                        <>
                          <Button
                            size="xs"
                            leftSection={<IconSend size={14} />}
                            onClick={() =>
                              setAssignment({
                                finding,
                                operatorId: defaultOperatorId || null,
                                note: auditFindingSuggestion(finding),
                                dueAt: "",
                              })
                            }
                          >
                            Enviar para responsável
                          </Button>

                          <Button
                            size="xs"
                            variant="subtle"
                            color="gray"
                            onClick={() =>
                              setActionModal({
                                finding,
                                action: "DISMISS",
                                note: "",
                              })
                            }
                          >
                            Descartar
                          </Button>
                        </>
                      )}

                      {finding.status === "PENDING_VALIDATION" && (
                        <>
                          <Button
                            size="xs"
                            color="green"
                            onClick={() =>
                              findingAction(finding.id, "VALIDATE")
                            }
                          >
                            Validar correção
                          </Button>

                          <Button
                            size="xs"
                            color="orange"
                            variant="light"
                            onClick={() =>
                              setActionModal({
                                finding,
                                action: "RETURN",
                                note: "",
                              })
                            }
                          >
                            Devolver
                          </Button>
                        </>
                      )}
                    </Group>
                  </Card>
                  </Stack>
                    );
                  })
              )}
            </Stack>
          </Paper>
          <AuditWorkflowAside findings={currentAudit.findings}/>
        </div></Tabs.Panel><Tabs.Panel value="checklist" pt="md"><Stack><AuditReviewSummary client={currentAudit.client.name} from={currentAudit.periodStart} to={currentAudit.periodEnd} status={currentAudit.status} checklist={currentAudit.checklist||[]} findings={currentAudit.findings} busy={reportBusy||pilotBusy||currentAudit.summary?.batch?.aiComplete===false} onFinish={()=>{if(currentAudit.status==="COMPLETED")void loadCompletionReport();else{setFinalNote("");setFinalizeOpened(true);}}}/><AuditChecklistPanel key={currentAudit.id} items={currentAudit.checklist||[]} findings={currentAudit.findings} completed={currentAudit.status==="COMPLETED"} source={currentAudit.summary?.source} hasDre={Boolean(currentAudit.files?.some(file=>file.type==="DRE"))} onReview={item=>openChecklistReview(item,currentAudit)}/></Stack></Tabs.Panel><Tabs.Panel value="base" pt="md"><Stack><AuditDirectorCoverage coverage={currentAudit.summary?.directorAudit}/>      {analysis && (
        <>
          <SimpleGrid cols={{ base: 2, md: 4 }}>
            <Metric
              title="Saúde"
              value={`${analysis.healthScore}%`}
              color={
                analysis.healthScore >= 80
                  ? "green"
                  : analysis.healthScore >= 60
                    ? "orange"
                    : "red"
              }
            />
            <Metric
              title="Críticos"
              value={analysis.metrics.critical}
              color="red"
            />
            <Metric
              title="Atenções"
              value={analysis.metrics.warnings}
              color="orange"
            />
            <Metric
              title="Reports"
              value={analysis.findings.length}
              color="blue"
            />
          </SimpleGrid>

          <Paper withBorder radius="lg" p="lg">
            <Group justify="space-between" align="flex-start" mb="md">
              <div>
                <Text fw={700}>Entradas e saídas analisadas</Text>
                <Text size="xs" c="dimmed">
                  Separação pelo sinal do valor identificado no extrato.
                </Text>
              </div>
              <Badge variant="light" color="gray">
                {analysis.metrics.sourceTransactionCount} no arquivo
              </Badge>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
              <Card withBorder radius="md" p="md">
                <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                  Entradas
                </Text>
                <Text fz={24} fw={800} c="green">
                  {analysis.metrics.entryCount}
                </Text>
                <Text size="sm" c="dimmed">
                  {formatMoney(analysis.metrics.entryTotal)}
                </Text>
              </Card>

              <Card withBorder radius="md" p="md">
                <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                  Saídas
                </Text>
                <Text fz={24} fw={800} c="red">
                  {analysis.metrics.exitCount}
                </Text>
                <Text size="sm" c="dimmed">
                  {formatMoney(analysis.metrics.exitTotal)}
                </Text>
              </Card>

              <Card withBorder radius="md" p="md">
                <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                  Movimentos prioritários
                </Text>
                <Text fz={24} fw={800} c="blue">
                  {analysis.metrics.priorityTransactionCount}
                </Text>
                <Text size="sm" c="dimmed">
                  Impostos, folha e pró-labore
                </Text>
              </Card>

              <Card withBorder radius="md" p="md">
                <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                  Desconsiderados
                </Text>
                <Text fz={24} fw={800} c="gray">
                  {analysis.metrics.compensatedTransactionCount
                    + analysis.metrics.genericIgnoredTransactionCount}
                </Text>
                <Text size="sm" c="dimmed">
                  {analysis.metrics.compensatedPairCount} par(es) e{" "}
                  {analysis.metrics.genericIgnoredTransactionCount} genérico(s)
                </Text>
              </Card>
            </SimpleGrid>

            {analysis.metrics.sourcesAnalyzed?.includes("DRE") && (
              <Alert color="green" icon={<IconCheck size={16} />} mt="md">
                DRE analisada em {analysis.metrics.dreMonths?.length ?? 0}
                {" "}competência(s), com {analysis.metrics.dreRecurringGroupsChecked ?? 0}
                {" "}grupo(s) recorrente(s) reconhecido(s) e {analysis.metrics.dreCategoryCount ?? 0}
                {" "}linha(s) lida(s).
              </Alert>
            )}

            {(analysis.metrics.compensatedPairCount > 0
              || analysis.metrics.genericIgnoredTransactionCount > 0) && (
              <Alert color="blue" icon={<IconCheck size={16} />} mt="md">
                Pares de entrada e saída do mesmo dia e valor, PIX sem
                identificação, recebimentos genéricos e transferências entre
                contas não geraram reports. Lançamentos prioritários e itens
                identificados permaneceram na análise.
              </Alert>
            )}
          </Paper>

          <Paper withBorder radius="lg" p="lg">
            <Group justify="space-between" mb="xs">
              <Text fw={700}>Saúde da auditoria</Text>
              <Text fw={800}>{analysis.healthScore}%</Text>
            </Group>

            <Progress
              value={analysis.healthScore}
              color={
                analysis.healthScore >= 80
                  ? "green"
                  : analysis.healthScore >= 60
                    ? "orange"
                    : "red"
              }
              size="lg"
              radius="xl"
            />

            <Text size="xs" c="dimmed" mt="xs">
              {analysis.passedChecks} de {analysis.totalChecks} verificações
              automáticas sem apontamentos.
            </Text>
          </Paper>
        </>
      )}

<AuditReadingSummary findings={currentAudit.findings}/>{isSupervisor&&currentAudit.status!=="COMPLETED"&&currentAudit.summary?.source==="CONTA_AZUL_API"&&<Paper withBorder p="sm"><Group justify="space-between"><div><Text size="sm" fw={600}>Conferência do extrato</Text><Text size="xs" c="dimmed">A análise anterior por títulos deve ser refeita com o Extrato de Movimentações. O histórico fica preservado.</Text></div><Button size="xs" variant="light" disabled={jobActive||pilotBusy} onClick={()=>{setSavedAudit(null);setOpenedAuditId(null);setAnalysis(null);setAutomaticAnalysis(null);setFile(null);}}>Refazer com o extrato</Button></Group></Paper>}{currentAudit.summary?.source==="CONTA_AZUL_API"&&<details><summary>Ferramentas de conferência do piloto</summary><AuditPilotPanel auditId={currentAudit.id} clientId={currentAudit.client.id} role={bootstrap.currentUser.role} completed={currentAudit.status==="COMPLETED"} onBusyChange={setPilotBusy}/></details>}<AuditBasePanel audit={currentAudit} movements={analysis?.movements}/></Stack></Tabs.Panel><Tabs.Panel value="history" pt="md"><AuditHistoryPanel findings={currentAudit.findings}/></Tabs.Panel></Tabs>
      )}

      <Modal opened={Boolean(statementPreview)} onClose={()=>setStatementPreview(null)} title="Conferir Extrato de Movimentações" centered size="lg">
        {statementPreview&&<Stack><Text fw={700}>{bootstrap.clients.find(c=>c.id===statementPreview.clientId)?.name}</Text><Text size="sm">{statementPreview.fileName} · {statementPreview.start.split("-").reverse().join("/")} a {statementPreview.end.split("-").reverse().join("/")}</Text><SimpleGrid cols={2}><Metric title="Linhas do período" value={statementPreview.currentRows} color="blue"/><Metric title="Linhas do mês anterior" value={statementPreview.historyRows} color="gray"/><Metric title="Entradas no extrato" value={(statementPreview.incomingCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})} color="green"/><Metric title="Saídas no extrato" value={(statementPreview.outgoingCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})} color="orange"/></SimpleGrid><Text size="xs" c="dimmed">O arquivo contém {statementPreview.sourceRows} linhas. Somente o período indicado gera ajustes; o mês anterior é comparativo. Linhas iguais são preservadas. Confira estes totais com o relatório do CA.</Text><Checkbox checked={statementAccepted} onChange={event=>setStatementAccepted(event.currentTarget.checked)} label="Conferi o cliente, período, quantidade de linhas e totais com o extrato original."/><Button disabled={!statementAccepted} loading={loading} onClick={()=>void runAnalysis(true)}>Confirmar extrato e analisar</Button></Stack>}
      </Modal>
      <Modal
        opened={!!checklistReview}
        onClose={() => setChecklistReview(null)}
        title="Revisar item do checklist"
        centered
        size="lg"
      >
        {checklistReview && (
          <Stack>
            <Paper withBorder radius="md" p="md">
              <Text size="xs" c="dimmed">
                {checklistReview.item.category}
              </Text>
              <Text fw={700} mt={2}>
                {checklistReview.item.title}
              </Text>
            </Paper>

            <Select
              label="Resultado da revisão"
              description="Defina o resultado da conferência feita pelo líder."
              required
              data={[
                { value: "COMPLIANT", label: "Conforme" },
                { value: "NON_COMPLIANT", label: "Não conforme" },
                { value: "NOT_APPLICABLE", label: "Não se aplica" },
              ]}
              value={
                checklistReview.status === "PENDING"
                  ? null
                  : checklistReview.status
              }
              onChange={(value) =>
                setChecklistReview({
                  ...checklistReview,
                  status:
                    (value as ChecklistReviewState["status"]) || "PENDING",
                })
              }
            />

            <Textarea
              label={
                checklistReview.status === "NON_COMPLIANT"
                  ? "Orientação do líder"
                  : "Observação da revisão"
              }
              description={
                checklistReview.status === "NON_COMPLIANT"
                  ? "Obrigatória. Explique o que foi identificado e direcione exatamente o que o operador deve conferir ou corrigir."
                  : "Registre contexto, evidências ou observações relevantes da conferência."
              }
              required={checklistReview.status === "NON_COMPLIANT"}
              minRows={4}
              value={checklistReview.note}
              onChange={(event) =>
                setChecklistReview({
                  ...checklistReview,
                  note: event.currentTarget.value,
                })
              }
            />

            {checklistReview.status === "NON_COMPLIANT" && (
              <>
                <Select
                  label="Responsável · operador ou supervisor"
                  description="A não conformidade será criada na fila de correções deste responsável."
                  required
                  searchable
                  data={bootstrap.operators.map((operator) => ({
                    value: operator.id,
                    label: operator.name,
                  }))}
                  value={checklistReview.operatorId}
                  onChange={(value) =>
                    setChecklistReview({
                      ...checklistReview,
                      operatorId: value,
                    })
                  }
                />

                <div>
                  <Text size="sm" fw={600} mb={6}>
                    Prazo para correção
                  </Text>
                  <input
                    type="date"
                    value={checklistReview.dueAt}
                    onChange={(event) =>
                      setChecklistReview({
                        ...checklistReview,
                        dueAt: event.currentTarget.value,
                      })
                    }
                    style={{
                      width: "100%",
                      padding: 10,
                      border: "1px solid #ced4da",
                      borderRadius: 8,
                    }}
                  />
                </div>

                <Alert color="blue">
                  Ao salvar como <b>Não conforme</b>, o sistema criará um
                  report com origem <b>Checklist do líder</b> e enviará
                  a orientação diretamente para o responsável selecionado.
                </Alert>
              </>
            )}

            <Group justify="flex-end">
              <Button
                variant="default"
                onClick={() => setChecklistReview(null)}
              >
                Cancelar
              </Button>

              <Button
                color={
                  checklistReview.status === "NON_COMPLIANT"
                    ? "orange"
                    : "blue"
                }
                disabled={
                  checklistReview.status === "PENDING" ||
                  (checklistReview.status === "NON_COMPLIANT" &&
                    (!checklistReview.note.trim() ||
                      !checklistReview.operatorId ||
                      !checklistReview.dueAt))
                }
                onClick={async () => {
                  try {
                    await checklistAction(checklistReview.item.id, {
                      status: checklistReview.status,
                      note: checklistReview.note,
                      operatorId: checklistReview.operatorId,
                      dueAt: checklistReview.dueAt || null,
                    });
                    setChecklistReview(null);
                  } catch (error) {
                    notifications.show({
                      color: "red",
                      title: "Checklist",
                      message:
                        error instanceof Error
                          ? error.message
                          : "Não foi possível salvar a revisão.",
                    });
                  }
                }}
              >
                {checklistReview.status === "NON_COMPLIANT"
                  ? "Salvar e enviar para responsável"
                  : "Salvar revisão"}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <Modal
        opened={!!assignment}
        onClose={() => setAssignment(null)}
        title="Enviar para responsável"
        centered
      >
        {assignment && (
          <Stack>
            <Select
              label="Responsável · operador ou supervisor"
              required
              searchable
              data={bootstrap.operators.map((operator) => ({
                value: operator.id,
                label: operator.name,
              }))}
              value={assignment.operatorId}
              onChange={(value) =>
                setAssignment({
                  ...assignment,
                  operatorId: value,
                })
              }
            />

            <Textarea
              label="Orientação do líder"
              description="Obrigatória. Diga exatamente o que deve ser conferido/corrigido."
              required
              minRows={4}
              value={assignment.note}
              onChange={(event) =>
                setAssignment({
                  ...assignment,
                  note: event.currentTarget.value,
                })
              }
            />

            <input
              type="date"
              value={assignment.dueAt}
              onChange={(event) =>
                setAssignment({
                  ...assignment,
                  dueAt: event.currentTarget.value,
                })
              }
              style={{
                padding: 10,
                border: "1px solid #ced4da",
                borderRadius: 8,
              }}
            />

            <Button
              rightSection={<IconArrowRight size={16} />}
              disabled={
                !assignment.operatorId ||
                !assignment.note.trim() ||
                !assignment.dueAt
              }
              onClick={async () => {
                await findingAction(assignment.finding.id, "ASSIGN", {
                  operatorId: assignment.operatorId,
                  note: assignment.note,
                  dueAt: assignment.dueAt || null,
                });
                setAssignment(null);
              }}
            >
              Enviar para correção
            </Button>
          </Stack>
        )}
      </Modal>

      <Modal
        opened={!!actionModal}
        onClose={() => setActionModal(null)}
        title={
          actionModal?.action === "DISMISS"
            ? "Descartar apontamento"
            : actionModal?.action === "COMPLETE" ? "Finalizar ajuste" : "Devolver ao responsável"
        }
        centered
      >
        {actionModal && (
          <Stack>
            <Textarea
              label={actionModal.action === "COMPLETE" ? "Justificativa / o que foi feito" : "Observação"}
              required
              minRows={4}
              maxLength={10000}
              value={actionModal.note}
              onChange={(event) =>
                setActionModal({
                  ...actionModal,
                  note: event.currentTarget.value,
                })
              }
            />

            <Button
              color={actionModal.action === "DISMISS" ? "gray" : actionModal.action === "COMPLETE" ? "green" : "orange"}
              disabled={!actionModal.note.trim()}
              onClick={async () => {
                try {
                  await findingAction(
                    actionModal.finding.id,
                    actionModal.action,
                    { note: actionModal.note },
                  );
                  setActionModal(null);
                } catch (error) {
                  notifications.show({ color: "red", title: "Auditoria", message: error instanceof Error ? error.message : "Não foi possível atualizar o ajuste." });
                }
              }}
            >
              {actionModal.action === "DISMISS"
                ? "Confirmar descarte"
                : actionModal.action === "COMPLETE" ? "Finalizar e enviar para conferência" : "Devolver para correção"}
            </Button>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}

function Metric({
  title,
  value,
  color,
}: {
  title: string;
  value: string | number;
  color: string;
}) {
  return (
    <Paper withBorder radius="lg" p="lg">
      <Group justify="space-between">
        <div>
          <Text size="xs" c="dimmed" fw={700} tt="uppercase">
            {title}
          </Text>
          <Text fz={28} fw={800}>
            {value}
          </Text>
        </div>

        <ThemeIcon size={42} radius="md" variant="light" color={color}>
          <IconAlertTriangle size={20} />
        </ThemeIcon>
      </Group>
    </Paper>
  );
}
