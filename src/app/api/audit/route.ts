import {attachDailyStatus} from "@/modules/audit/server/daily-collection";
import {essentialFinancialResult} from "@/modules/audit/essential-review";
import {statementControl} from "@/modules/audit/statement-policy";
import {auditFindingSuggestion,ADJUSTMENT_SUGGESTION_LABEL} from "@/modules/audit/finding-suggestions";
import {analyzeDirectorStandard} from "@/modules/audit/director-engine";
import {directorFacts} from "@/modules/audit/director-facts";
import {documentAuditReading,queueDocumentAudit} from "@/modules/audit/server/document-reading";
import {requireBatchPermission,auditBatchClients} from "@/modules/audit/server/batch-access";
import {runAuditBatchWorker} from "@/modules/audit/server/batch-worker";
import {after} from "next/server";
import {auditProgramming} from "@/modules/audit/server/programming";
import {auditGeneration,guardAuditGeneration} from "@/modules/audit/server/epoch";
import { NextResponse } from "next/server";
import type { AuditFileType, AuditFindingSeverity, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  canSuperviseAudit,
  getAuditMember,
  isAuditAdministrator,
} from "@/modules/audit/auth";
import { DEFAULT_AUDIT_CHECKLIST } from "@/modules/audit/checklist";

type AuditFindingInput = {
  flow?: unknown;
  ruleCode?: unknown;
  title?: unknown;
  description?: unknown;
  severity?: unknown;
  subject?: unknown;
  category?: unknown;
  competence?: unknown;
  amount?: unknown;
  evidence?: unknown;
};

type AuditFileInput = {
  type?: unknown;
  name?: unknown;
  mimeType?: unknown;
  size?: unknown;
  parsedSummary?: unknown;
};

const ALLOWED_FILE_TYPES = new Set<AuditFileType>(["MOVEMENTS", "DRE"]);

function auditSeverity(value: unknown): AuditFindingSeverity {
  return value === "CRITICAL" || value === "WARNING" ? value : "INFO";
}

function auditFlow(value: unknown) {
  return value === "PAYABLE" || value === "RECEIVABLE" ? value : "GENERAL";
}

function optionalText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function optionalEvidence(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) return undefined;
  return value as Prisma.InputJsonValue;
}

export async function GET(request:Request) {
  const member = await getAuditMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });

  const supervisor = canSuperviseAudit(member.role, member.isTeamLeader);
  const administrator = isAuditAdministrator(member.role);
  const assignedOnly=new URL(request.url).searchParams.get("assigned")==="me";
  const myFindings:Prisma.AuditFindingWhereInput={operatorId:member.userId,status:{in:["SENT","IN_PROGRESS","RETURNED"]}};
  const where = assignedOnly ? {organizationId:member.organizationId,findings:{some:myFindings}} : administrator
    ? { organizationId: member.organizationId }
    : supervisor
      ? { organizationId: member.organizationId, supervisorId: member.userId }
      : {
          organizationId: member.organizationId,
          findings: { some: { operatorId: member.userId } },
        };

  const audits = await prisma.audit.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: supervisor && !assignedOnly ? 40 : undefined,
    include: {
      client: {
        select: {
          id: true,
          name: true,
          payableResponsibleId: true,
          receivableResponsibleId: true,
        },
      },
      supervisor: { select: { id: true, name: true, email: true } },
      findings: {
        where: assignedOnly ? myFindings : supervisor ? undefined : { operatorId: member.userId },
        orderBy: [{ severity: "asc" }, { createdAt: "asc" }],
        include: { operator: { select: { id: true, name: true, email: true } }, interactions: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true, email: true } } } } },
      },
      files: true,
      checklist: { orderBy: { position: "asc" } },
    },
  });
  return NextResponse.json({
    audits:await attachDailyStatus(member.organizationId,audits),
    role: member.role,
    userId: member.userId,
    canSupervise: supervisor,
  });
}

export async function POST(request: Request) {
  const member = await getAuditMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  if (!canSuperviseAudit(member.role, member.isTeamLeader)) return NextResponse.json({ error: "Apenas líderes podem criar auditorias." }, { status: 403 });
  try{await requireBatchPermission(member,"create");}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Sem acesso."},{status:403});}
  const generation=await auditGeneration(member.organizationId);

  const body = await request.json();
  const clientId = String(body.clientId || "");
  const client = await prisma.client.findFirst({ where: { id: clientId, organizationId: member.organizationId, active: true }, select: { id: true,name:true } });
  if (!client||!(await auditBatchClients(member)).some(c=>c.id===clientId)) return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
  let programming;
  try{programming=await auditProgramming(member.organizationId,clientId,body.activityId);}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Programação inválida."},{status:400});}
  const findings: AuditFindingInput[] = []; // Recompute from exact source rows; never trust client-side legacy findings.
  const legacyFile = body.file ?? {};
  const receivedFiles: AuditFileInput[] = Array.isArray(body.files)
    ? body.files
    : [{ ...legacyFile, type: "MOVEMENTS" }];
  const files = receivedFiles
    .map((file) => ({
      type: ALLOWED_FILE_TYPES.has(file.type as AuditFileType)
        ? file.type as AuditFileType
        : "MOVEMENTS" as AuditFileType,
      name: String(file.name || (file.type === "DRE" ? "DRE Gerencial.pdf" : "Extrato de Movimentações.pdf")),
      mimeType: optionalText(file.mimeType) || "application/pdf",
      size: Number(file.size || 0) || null,
      parsedSummary: optionalEvidence(file.parsedSummary),
    }));

  if (!files.some((file) => file.type === "MOVEMENTS")) {
    return NextResponse.json({ error: "Envie o Extrato de Movimentações." }, { status: 400 });
  }

  if(body.statementConfirmed!==true)return NextResponse.json({error:"Confira o cliente, período, quantidade de linhas e totais do extrato antes de iniciar."},{status:400});
  let reading;try{reading=documentAuditReading(clientId,String(body.periodStart||""),String(body.periodEnd||""),{movements:body.movements,historyMovements:body.historyMovements,dre:body.dre});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Base do PDF inválida."},{status:400});}
  const control=statementControl(body.movements,body.historyMovements||[]);
  if(Object.entries(control).some(([key,value])=>body.statementControl?.[key]!==value))return NextResponse.json({error:"Os totais ou a quantidade de linhas diferem da conferência do extrato."},{status:400});
  const director=analyzeDirectorStandard({rows:directorFacts(reading),start:reading.start,end:reading.end,historyStart:reading.history.start,clientName:client.name,source:"PDF_REPORTS"});
  findings.push(...director.findings);
  const essential=essentialFinancialResult(director.context.currentRecords,director.context.historyRecords,director.findings);
  for(const finding of findings){const evidence=Array.isArray(finding.evidence)?finding.evidence:[];finding.evidence=[...evidence.filter(e=>!e||typeof e!=="object"||e.label!==ADJUSTMENT_SUGGESTION_LABEL),{label:ADJUSTMENT_SUGGESTION_LABEL,value:auditFindingSuggestion({title:String(finding.title||"Apontamento"),ruleCode:optionalText(finding.ruleCode),description:optionalText(finding.description)||undefined,evidence})}];}
  reading.analysisContext={...reading.analysisContext as object,director:{version:director.version,coverage:director.coverage,context:director.context},directorCandidates:director.findings};
  const audit = await prisma.$transaction(async tx=>{await guardAuditGeneration(tx,member.organizationId,generation);const created=await tx.audit.create({
    data: {
      organizationId: member.organizationId,
      clientId,
      supervisorId: member.userId,
      status: "ANALYZED",
      referenceLabel: body.referenceLabel || null,
      periodStart: body.periodStart ? new Date(`${body.periodStart}T12:00:00`) : null,
      periodEnd: body.periodEnd ? new Date(`${body.periodEnd}T12:00:00`) : null,
      healthScore: essential.healthScore,
      totalChecks: essential.totalChecks,
      passedChecks: essential.passedChecks,
      summary: {criteriaVersion:2,statementControl:body.statementControl??null,directorAudit:{version:director.version,coverage:director.coverage,context:director.context} as unknown as Prisma.InputJsonValue,source:"PDF_REPORTS",...(programming?{programming}:{}),metrics:essential.metrics,limitations:["Os relatórios PDF não confirmam o saldo de cada conta transitória nem a data de baixa de cada título. Essas conferências exigem a API ou revisão manual do gestor."]},
      files: { create: files.map((file) => ({
        type: file.type,
        name: file.name,
        mimeType: file.mimeType,
        size: file.size,
        periodStart: body.periodStart ? new Date(`${body.periodStart}T12:00:00`) : null,
        periodEnd: body.periodEnd ? new Date(`${body.periodEnd}T12:00:00`) : null,
        parsedSummary: file.parsedSummary ?? (file.type === "MOVEMENTS" ? {
          sourceTransactionCount: Number(
            body.metrics?.sourceTransactionCount ?? 0,
          ),
          transactionCount: Number(body.metrics?.transactionCount ?? 0),
          entryCount: Number(body.metrics?.entryCount ?? 0),
          exitCount: Number(body.metrics?.exitCount ?? 0),
          entryTotal: Number(body.metrics?.entryTotal ?? 0),
          exitTotal: Number(body.metrics?.exitTotal ?? 0),
          priorityTransactionCount: Number(
            body.metrics?.priorityTransactionCount ?? 0,
          ),
          compensatedPairCount: Number(
            body.metrics?.compensatedPairCount ?? 0,
          ),
          compensatedTransactionCount: Number(
            body.metrics?.compensatedTransactionCount ?? 0,
          ),
          genericIgnoredTransactionCount: Number(
            body.metrics?.genericIgnoredTransactionCount ?? 0,
          ),
          months: body.metrics?.months ?? [],
        } : {
          categoryCount: Number(body.metrics?.dreCategoryCount ?? 0),
          recurringGroupsChecked: Number(body.metrics?.dreRecurringGroupsChecked ?? 0),
          missingRecurringGroups: Number(body.metrics?.dreMissingRecurringGroups ?? 0),
          materialVariations: Number(body.metrics?.dreMaterialVariations ?? 0),
          resultAlerts: Number(body.metrics?.dreResultAlerts ?? 0),
          months: body.metrics?.dreMonths ?? [],
          company: body.metrics?.dreCompany ?? null,
        }),
      })) },
      findings: { create: findings.map((finding) => ({
        source: "AUTOMATIC" as const,
        flow: auditFlow(finding.flow),
        ruleCode: optionalText(finding.ruleCode),
        title: String(finding.title || "Ponto de auditoria"),
        description: String(finding.description || ""),
        severity: auditSeverity(finding.severity),
        subject: optionalText(finding.subject),
        category: optionalText(finding.category),
        competence: optionalText(finding.competence),
        amount: typeof finding.amount === "number" ? finding.amount : null,
        evidence: optionalEvidence(finding.evidence),
      })) },
      checklist: { create: DEFAULT_AUDIT_CHECKLIST.map((item, index) => ({ category: item.category, title: item.title, description: item.description, mandatory: true, position: index + 1 })) },
    },
    include: { client: true, findings: true, files: true, checklist: true },
  });
  const jobId=await queueDocumentAudit(tx,member,created,reading);
  return {...created,status:"DRAFT",jobId};
  });
  after(async()=>{await runAuditBatchWorker({batchId:audit.jobId,organizationId:member.organizationId});});
  return NextResponse.json({ audit,job:{id:audit.jobId,status:"QUEUED",mode:"SINGLE"} }, { status: 201 });
}
