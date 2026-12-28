import {automaticRoutine,paymentWindowSource} from "./automatic-routines";
import {automaticRoutineSchedule} from "./automatic-routines-server";
import {shiftDay} from "./analytics";
import {reportRoutine,reportRoutineSchedule,validReportCluster} from "./report-routine";
import {defaultReportOwner} from "./report-routine-server";
import {managerRoutine} from "./manager-owner";
import {defaultClientManager} from "./manager-owner-server";
import {reassignRoutine} from "./routine-reassign-server";
import {inheritedOwner,fillMissingRoutineOwners} from "./routine-ownership-server";
import {routineClientSuspended} from "./routine-client-state";
import {reconciliation,routinePriority} from "./routine-policy";
import "server-only";
import { prisma } from "@/lib/prisma";
import { type Prisma } from "@/generated/prisma/client";
import { requireRoutineDeletion } from "./routine-delete-server";
import { type getOperationMember } from "./auth";
import { OperationTimerError } from "./timer-server";
import { operationToday } from "./activity-deadline";
import { operationTeamCatalog } from "./team-catalog";
import { operationClientTeam, canonicalTeam } from "./teams";
import { responsibleForProcess } from "./responsible";
import { routineScheduleKey } from "./routine-schedule";
import { routineDates, ROUTINE_EDIT_REMOVAL, untouchedRoutineActivity } from "./routine-edit-plan";
import type { RoutineEdit } from "./edit-model";
import {routineHolidayBehavior} from "./routine-calendar";
type Member = NonNullable<Awaited<ReturnType<typeof getOperationMember>>>;

export async function editRoutine(member: Member, id: string, input: RoutineEdit, options: {futureOnly?:boolean} = {}) {
  requireRoutineDeletion(member);
  const team = canonicalTeam(input.team);
  if (team && !(await operationTeamCatalog(member.organizationId)).options.includes(team)) throw new OperationTimerError("Selecione uma equipe da lista.", 400);
  if (input.responsibleId && !await prisma.organizationMember.findFirst({ where: { organizationId: member.organizationId, userId: input.responsibleId, role: { not: "CLIENT" } }, select: { id: true } })) throw new OperationTimerError("Colaborador não encontrado nesta organização.", 400);
  let changedWindowClient:string|null=null;
  const result = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operations-reset-" + member.organizationId}))`;
    await tx.$queryRaw`SELECT cp.id FROM "OperationClientProcess" cp JOIN "Client" c ON c.id=cp."clientId" WHERE cp.id=${id} AND c."organizationId"=${member.organizationId} FOR UPDATE OF cp`;
    const configuration = await tx.operationClientProcess.findFirst({ where: { id, active: true, client: { organizationId: member.organizationId } }, include: { client: true, process: { include: { checklistTemplates: { orderBy: { position: "asc" } } } } } });
    if (!configuration||configuration.active===false||configuration.process.active===false) throw new OperationTimerError("Rotina não encontrada ou desativada.", 404);
    if (configuration.updatedAt.toISOString() !== input.expectedUpdatedAt) throw new OperationTimerError("A rotina mudou. Reabra a edição para conferir os dados atuais.", 409);
    if(await routineClientSuspended(tx,member.organizationId,configuration.clientId))throw new OperationTimerError("Reative as rotinas deste cliente antes de alterar a programação.",409);
    const auto=await automaticRoutineSchedule(tx,member.organizationId,configuration.clientId,configuration.process.name,(configuration.recurrenceData as {startDate?:string})?.startDate||operationToday(),input.recurrenceData.dueTime,true,input.responsibleId,input);
    if(auto)input={...input,recurrenceType:auto.recurrenceType,recurrenceData:auto.recurrenceData};
    if(paymentWindowSource(configuration.process.name))changedWindowClient=configuration.clientId;
    const report=reportRoutine(configuration.process.name);
    if(report){
      const saved=(configuration.recurrenceData||{}) as {startDate?:string;reportCluster?:unknown};
      const cluster=input.recurrenceData.reportCluster|| (validReportCluster(saved.reportCluster)?saved.reportCluster:configuration.client.cluster);
      if(!validReportCluster(cluster))throw new OperationTimerError("Selecione o cluster do envio.",400);
      input={...input,...reportRoutineSchedule(cluster,saved.startDate||operationToday(),input.recurrenceData.dueTime)};
    }
    const responsibleId = auto?input.responsibleId||auto.defaultOwner:report?input.responsibleId||await defaultReportOwner(tx,member.organizationId,configuration.clientId):managerRoutine(configuration.process.name)?input.responsibleId||await defaultClientManager(tx,member.organizationId,configuration.client):input.responsibleId || await inheritedOwner(tx,configuration.clientId,configuration.process.name,true) || responsibleForProcess(configuration.client, configuration.process);
    if(automaticRoutine(configuration.process.name)&&!responsibleId)throw new OperationTimerError("Defina o responsável da rotina de origem ou escolha um colaborador.",409);
    const responsibleChanged = (configuration.responsibleId ?? null) !== responsibleId;
    if (responsibleChanged && responsibleId) {
      await tx.$queryRaw`SELECT "userId" FROM "OrganizationMember" WHERE "organizationId"=${member.organizationId} AND "userId"=${responsibleId} FOR SHARE`;
      if (!await tx.organizationMember.findFirst({where:{organizationId:member.organizationId,userId:responsibleId,role:{not:"CLIENT"}},select:{userId:true}})) throw new OperationTimerError("O novo responsável não pertence mais à organização. Atualize a rotina.",409);
    }
    const others = await tx.operationClientProcess.findMany({ where: { id: { not: id }, clientId: configuration.clientId, processId: configuration.processId, active: true } });
    if (others.some(other => routineScheduleKey(other.recurrenceType, other.recurrenceData) === routineScheduleKey(input.recurrenceType, input.recurrenceData))) throw new OperationTimerError("Já existe outra rotina com esta programação. Confira as possíveis duplicadas.", 409);
    const today = options.futureOnly?shiftDay(operationToday(),1):operationToday(), start = new Date(today + "T00:00:00Z");
    if (responsibleChanged) await tx.$queryRaw`SELECT id FROM "OperationActivity" WHERE "clientProcessId"=${id} AND "organizationId"=${member.organizationId} ORDER BY id FOR UPDATE`;
    else await tx.$queryRaw`SELECT id FROM "OperationActivity" WHERE "clientProcessId"=${id} AND "organizationId"=${member.organizationId} AND ("scheduledDate">=${start} OR "occurrenceDate">=${start}) ORDER BY id FOR UPDATE`;
    const activities = await tx.operationActivity.findMany({ where: { clientProcessId: id, organizationId: member.organizationId, OR:[{scheduledDate:{gte:start}},{occurrenceDate:{gte:start}}] }, include: { timeEntries: { select: { id: true } }, comments: { select: { id: true } }, attachments: { select: { id: true } }, checklistItems: { select: { completed: true, disregardedAt: true, comment: true } } }, orderBy: { scheduledDate: "asc" }, take: 10001 });
    if (activities.length > 10000) throw new OperationTimerError("Esta rotina possui muitas atividades futuras. Divida a programação em períodos menores.", 422);
    const horizon = new Date(Math.max(+new Date((input.recurrenceData.startDate>today?input.recurrenceData.startDate:today)+"T00:00:00Z") + 89 * 86400000, ...activities.map(activity => +(activity.scheduledDate || start))));
    if (+horizon - +start > 730 * 86400000) throw new OperationTimerError("O horizonte desta rotina excede dois anos. Reduza a programação antes de editar.", 422);
    const holidays = await tx.operationHoliday.findMany({ where: { organizationId: member.organizationId, date: { gte: new Date(+start - 370 * 86400000), lte: new Date(+horizon + 370 * 86400000) } }, select: { date: true } });
    const dates = routineDates(input, today, horizon.toISOString().slice(0, 10), new Set(holidays.map(holiday => holiday.date.toISOString().slice(0, 10))));
    await tx.operationClientProcess.update({ where: { id }, data: { responsibleId, team, priority: routinePriority(configuration.process.name,input.priority) as typeof input.priority, notifyClient: !reconciliation(configuration.process.name)&&input.notifyClient, auditEnabled: input.auditEnabled, recurrenceType: input.recurrenceType, recurrenceData: {...input.recurrenceData,...(auto?{standardCalendarReady:true}:{}),holidayBehavior:routineHolidayBehavior(input.recurrenceType,input.recurrenceData)} } });
    let updated = 0, removed = 0, created = 0, preserved = 0;
    const existing = new Map(activities.map(activity => [(activity.occurrenceDate||activity.scheduledDate)!.toISOString().slice(0, 10), activity]));
    for (const activity of activities) {
      if(options.futureOnly&&activity.scheduledDate&&activity.scheduledDate.toISOString().slice(0,10)<=operationToday()){preserved++;continue;}
      const day = (activity.occurrenceDate||activity.scheduledDate)!.toISOString().slice(0, 10), dueAt = dates.get(day);
      if (!untouchedRoutineActivity(activity) || activity.deletedAt && activity.deletionReason !== ROUTINE_EDIT_REMOVAL) { preserved++; continue; }
      if (dueAt) {
        await tx.operationActivity.update({ where: { id: activity.id }, data: { ...((!responsibleChanged || options.futureOnly) && (activity.responsibleId??null)===(configuration.responsibleId??null) ? { responsibleId } : {}), team:operationClientTeam(configuration.client)||team, priority: routinePriority(configuration.process.name,input.priority) as typeof input.priority, ...(report&&input.recurrenceData.reportCluster?{clientCluster:input.recurrenceData.reportCluster}:{}), dueAt, deletedAt: null, deletedById: null, deletionReason: null } }); updated++;
        await tx.operationEvent.create({ data: { activityId: activity.id, userId: member.userId, type: "STATUS_CHANGED", message: "Programação atualizada pela edição da rotina.", metadata: { routineId: id, action: "EDIT_ROUTINE" } } });
      } else if (!activity.deletedAt) {
        await tx.operationActivity.update({ where: { id: activity.id }, data: { deletedAt: new Date(), deletedById: member.userId, deletionReason: ROUTINE_EDIT_REMOVAL } }); removed++;
        await tx.operationEvent.create({ data: { activityId: activity.id, userId: member.userId, type: "ACTIVITY_DELETED", message: "Atividade sem execução removida pela alteração dos dias da rotina.", metadata: { routineId: id } } });
      }
    }
    for (const [day, dueAt] of dates) {
      if (existing.has(day)) continue;
      const scheduledDate = new Date(day + "T00:00:00Z"), process = configuration.process;
      const data: Prisma.OperationActivityUncheckedCreateInput = { organizationId: member.organizationId, clientId: configuration.clientId, processId: configuration.processId, clientProcessId: id, responsibleId, team:operationClientTeam(configuration.client)||team, scheduledDate, occurrenceDate:scheduledDate, title: process.name, department: process.department, description: process.description, dueAt, legalDate: scheduledDate, competence: day.slice(0, 7), subjectToFine: process.subjectToFine, priority:routinePriority(configuration.process.name,input.priority) as typeof input.priority, clientCluster: report&&input.recurrenceData.reportCluster?input.recurrenceData.reportCluster:configuration.client.cluster, checklistItems: { create: process.checklistTemplates.map(item => ({ templateId: item.id, title: item.title, description: item.description, mandatory: item.mandatory, requiresComment: item.requiresComment, requiresAttachment: item.requiresAttachment, allowedFileTypes: item.allowedFileTypes, allowDisregard: item.allowDisregard, position: item.position })) }, events: { create: { userId: member.userId, type: "CREATED", message: "Atividade gerada pela edição da rotina." } } };
      await tx.operationActivity.create({ data }); created++;
    }
    const transfer = responsibleChanged && !options.futureOnly ? await reassignRoutine(tx, member, id, responsibleId) : { transferred: 0, pausedTimers: 0 };
    const dependentTransfer=await fillMissingRoutineOwners(tx,member,configuration.clientId,configuration.process.name,responsibleId);
    return { updated, removed, created, preserved, transferred:transfer.transferred+dependentTransfer.transferred,pausedTimers:transfer.pausedTimers+dependentTransfer.pausedTimers };
  }, { maxWait: 10000, timeout: 50000 });
  if(changedWindowClient){const {refreshReceiptWindowsSafely}=await import("./automatic-routines-refresh");return {...result,warning:await refreshReceiptWindowsSafely(member,changedWindowClient)};}
  return result;
}
