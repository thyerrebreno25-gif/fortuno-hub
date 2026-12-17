import {buildPendingAge} from "@/modules/operations/pending-age";
import {clientFilterOptions,clientViewId,expandClientIds,groupClientRows} from "@/modules/clients/groups";
import {adHocEntries} from "@/modules/operations/ad-hoc-server";
import {AD_HOC_PROCESS_ID} from "@/modules/operations/ad-hoc-model";
import {buildOperatorWorkload} from "@/modules/operations/workload";
import { operationTeamCatalog } from "@/modules/operations/team-catalog";
import { canonicalTeam,operationClientTeam,activityTeamWhere } from "@/modules/operations/teams";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { getOperationMember } from "@/modules/operations/auth";
import { analyticsPeriod, brazilDay, buildOperationsAnalytics, precedingPeriod, shiftDay } from "@/modules/operations/analytics";
export const maxDuration = 60;
const person = { id: true, name: true, email: true } as const;
const activitySelect = {subjectToFine:true, id: true, title: true, status: true, scheduledDate: true, createdAt: true, dueAt: true, completedAt: true, responsibleId: true, team: true, clientCluster: true, client: { select: { id: true, name: true, cluster: true,notionSquad:true,serviceSquad:true } }, process: { select: { id: true, name: true } }, responsible: { select: person } } as const;
const filters = z.object({ from: z.string().optional(), to: z.string().optional(), clientId: z.string().max(100).optional(), operatorId: z.string().max(100).optional(), processId: z.string().max(100).optional(), team: z.string().max(200).optional(), cluster: z.enum(["A", "B", "C"]).optional() });
export async function GET(request: Request) {
  try {
    const member = await getOperationMember();
    if (!member) return NextResponse.json({ error: "Sessão inválida ou sem permissão para consultar a operação." }, { status: 403 });
    if(!["MASTER","ADMIN","MANAGER"].includes(member.role))return NextResponse.json({error:"O painel de tempo é restrito à gestão."},{status:403});
    const params = filters.parse(Object.fromEntries(new URL(request.url).searchParams)), today = brazilDay();
    let period;
    try { period = analyticsPeriod(params.from || `${today.slice(0, 7)}-01`, params.to || today); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Período inválido." }, { status: 400 }); }
    const ownOnly = member.role === "OPERATOR";
    if (ownOnly && params.operatorId && params.operatorId !== member.userId) return NextResponse.json({ error: "Seu perfil permite consultar apenas seus próprios apontamentos." }, { status: 403 });
    const operatorId = ownOnly ? member.userId : params.operatorId || undefined;
    const catalog = await operationTeamCatalog(member.organizationId);
    const selectedClientIds=params.clientId?expandClientIds([params.clientId]):null;
    const base: Prisma.OperationActivityWhereInput = { organizationId: member.organizationId, deletedAt: null,
      ...(selectedClientIds ? { clientId: selectedClientIds.length===1?selectedClientIds[0]:{in:selectedClientIds} } : {}), ...(params.processId ? { processId: params.processId } : {}), ...(params.team ? { AND:[activityTeamWhere(params.team,catalog.values)] } : {}), ...(params.cluster ? { clientCluster: params.cluster } : {}) };
    const now=new Date(),todayStart=new Date(today+"T00:00:00Z"),todayEnd=new Date(shiftDay(today,1)+"T00:00:00Z");
    const previous = precedingPeriod(period), rangeStart = new Date(`${previous.from}T00:00:00Z`), rangeEnd = new Date(`${shiftDay(period.to, 1)}T00:00:00Z`);
    const [activities, entries, clients, members, processes] = await Promise.all([
      prisma.operationActivity.findMany({ where: { ...base, ...(operatorId ? { responsibleId: operatorId } : {}), OR: [{ scheduledDate: { gte: rangeStart, lt: rangeEnd } }, { scheduledDate: null, createdAt: { gte: previous.start, lt: period.end } },{status:{notIn:["COMPLETED","DISREGARDED"]},OR:[{scheduledDate:{lt:todayEnd}},{scheduledDate:null}]},{scheduledDate:{gte:todayStart,lt:todayEnd}}] }, select: activitySelect, orderBy: { id: "asc" }, take: 20001 }),
      prisma.operationTimeEntry.findMany({ where: { ...(operatorId ? { userId: operatorId } : {}), startedAt: { lt: period.end }, OR: [{ endedAt: { gte: previous.start } }, { endedAt: null }], activity: base }, select: { id: true, activityId: true, userId: true, startedAt: true, endedAt: true, seconds: true, source: true, user: { select: person }, activity: { select: activitySelect } }, orderBy: { id: "asc" }, take: 100001 }),
      prisma.client.findMany({ where: { organizationId: member.organizationId, ...(ownOnly ? { operationActivities: { some: { deletedAt: null, OR: [{ responsibleId: member.userId }, { timeEntries: { some: { userId: member.userId } } }] } } } : {}) }, select: { id: true, name: true,cluster:true,notionSquad:true,serviceSquad:true }, orderBy: { name: "asc" } }),
      prisma.organizationMember.findMany({ where: { organizationId: member.organizationId, role: { not: "CLIENT" }, ...(ownOnly ? { userId: member.userId } : {}) }, select: { user: { select: person } }, orderBy: { createdAt: "asc" } }),
      prisma.operationProcess.findMany({ where: { organizationId: member.organizationId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    if (activities.length > 20000 || entries.length > 100000) return NextResponse.json({ error: "O período possui muitos registros. Reduza as datas ou filtre um cliente ou operador para consultar os totais completos." }, { status: 422 });
    const normalizedActivities=activities.map(a=>({...a,team:canonicalTeam(a.team)||operationClientTeam(a.client)})),normalizedEntries=entries.map(e=>({...e,activity:{...e.activity,team:canonicalTeam(e.activity.team)||operationClientTeam(e.activity.client)}}));
    const avulsa=(!params.processId||params.processId===AD_HOC_PROCESS_ID)?(await adHocEntries(member.organizationId,previous.from,period.to,new Date(),operatorId?[operatorId]:undefined)).filter(e=>(!selectedClientIds||selectedClientIds.includes(e.activity.client.id))&&(!params.team||canonicalTeam(e.activity.team)===canonicalTeam(params.team))&&(!params.cluster||e.activity.clientCluster===params.cluster)):[];
    const analytics = buildOperationsAnalytics(normalizedActivities, [...normalizedEntries,...avulsa], period, new Date(), operatorId);
    const byId=new Map(analytics.byClient.map(c=>[c.id,c]));
    const visibleClients=clients.filter(c=>(!selectedClientIds||selectedClientIds.includes(c.id))&&(!params.cluster||c.cluster===params.cluster)&&(!params.team||canonicalTeam(operationClientTeam(c))===canonicalTeam(params.team)||byId.has(clientViewId(c.id))));
    const allClientTimes=groupClientRows(visibleClients,c=>c).map(group=>byId.get(group.id)||{id:group.id,name:group.name,planned:0,completed:0,pending:0,overdue:0,withoutTime:0,worked:0,seconds:0,runningSeconds:0,averageSeconds:0,share:0,previousSeconds:0}).sort((a,b)=>b.seconds-a.seconds||a.name.localeCompare(b.name,"pt-BR"));
    const result = { ...analytics,allClientTimes,pendingAge:buildPendingAge(normalizedActivities,now),workload:buildOperatorWorkload(normalizedActivities,members.map(m=>m.user).filter(m=>!operatorId||m.id===operatorId),period,now), options: { clients:clientFilterOptions(clients,params.clientId?[params.clientId]:[]).map(c=>({id:c.value,name:c.label})), operators: members.map((item) => ({ id: item.user.id, name: item.user.name || item.user.email })), processes:[...processes,{id:AD_HOC_PROCESS_ID,name:"Atividades avulsas"}], teams: catalog.options }, ownOnly, preferenceScope:member.organizationId+":"+member.userId, currentUserId: member.userId };
    if (Buffer.byteLength(JSON.stringify(result), "utf8") > 4000000) return NextResponse.json({ error: "O detalhamento deste período é muito extenso. Filtre por cliente, operador ou um período menor para obter o relatório completo." }, { status: 422 });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ZodError) return NextResponse.json({ error: "Confira os filtros informados." }, { status: 400 });
    return NextResponse.json({ error: "Não foi possível consultar o painel de tempo. Tente novamente." }, { status: 500 });
  }
}
