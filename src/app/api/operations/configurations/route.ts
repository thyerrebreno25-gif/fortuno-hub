import {previousBusinessRoutine} from "@/modules/operations/routine-calendar";
import {automaticRoutine,paymentWindowSource} from "@/modules/operations/automatic-routines";
import {automaticRoutineSchedule} from "@/modules/operations/automatic-routines-server";
import {refreshReceiptWindowsSafely} from "@/modules/operations/automatic-routines-refresh";
import {reportRoutine,reportRoutineSchedule,validReportCluster} from "@/modules/operations/report-routine";
import {defaultReportOwner} from "@/modules/operations/report-routine-server";
import {managerRoutine} from "@/modules/operations/manager-owner";
import {defaultClientManager} from "@/modules/operations/manager-owner-server";
import {inheritedOwner,fillMissingRoutineOwners} from "@/modules/operations/routine-ownership-server";
import {routineClientSuspended} from "@/modules/operations/routine-client-state";
import {OperationTimerError} from "@/modules/operations/timer-server";
import {reconciliation,routinePriority} from "@/modules/operations/routine-policy";
import { operationTeamCatalog } from "@/modules/operations/team-catalog";
import { operationClientTeam, canonicalTeam } from "@/modules/operations/teams";
import { routineScheduleKey } from "@/modules/operations/routine-schedule";
import { brazilDay } from "@/modules/operations/analytics";
import {operationDayRange} from "@/modules/operations/activity-deadline";
import {routineHolidayBehavior} from "@/modules/operations/routine-calendar";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canManageOperations, getOperationMember } from "@/modules/operations/auth";
import { generateActivitiesForConfigurationRange } from "@/modules/operations/recurrence";

export const maxDuration=60;

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export async function POST(request: Request) {
  try {
    const member = await getOperationMember();
    if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
    if (!canManageOperations(member.role)||member.canEdit===false) return NextResponse.json({ error: "Sem permissão para configurar rotinas." }, { status: 403 });

    const body = (await request.json()) as Record<string, unknown>;
    const clientId = String(body.clientId || "");
    const processId = String(body.processId || "");
    if (!clientId || !processId) return NextResponse.json({ error: "Selecione cliente e processo." }, { status: 400 });

    const [client, process] = await Promise.all([
      prisma.client.findFirst({ where: { id: clientId, organizationId: member.organizationId } }),
      prisma.operationProcess.findFirst({ where: { id: processId, organizationId: member.organizationId, active: true } }),
    ]);
    if (!client || !process) return NextResponse.json({ error: "Cliente ou processo não encontrado." }, { status: 404 });
    const standard=await automaticRoutineSchedule(prisma,member.organizationId,clientId,process.name,brazilDay(),"18:00",body.confirmWithoutPaymentWindow===true,typeof body.responsibleId==="string"?body.responsibleId:null);
    if(standard)Object.assign(body,{recurrenceType:standard.recurrenceType,recurrenceData:standard.recurrenceData});
    const report=reportRoutine(process.name);
    if(report){
      const supplied=(body.recurrenceData as {reportCluster?:unknown}|undefined)?.reportCluster;
      if(supplied!==undefined&&!validReportCluster(supplied))return NextResponse.json({error:"Selecione um cluster A, B ou C."},{status:400});
      const cluster=validReportCluster(supplied)?supplied:client.cluster;
      if(!validReportCluster(cluster))return NextResponse.json({error:"Selecione o cluster do envio."},{status:400});
      Object.assign(body,reportRoutineSchedule(cluster,brazilDay()));
    }
    const recurrence=body.recurrenceData as {weekdays?:unknown;monthDays?:unknown;startDate?:string;endDate?:string;dailyMode?:string;interval?:number}|undefined;
    if(recurrence?.startDate!==undefined||body.recurrenceType==="MONTHLY"||body.recurrenceType==="DAILY"&&Number(recurrence?.interval)===15){
      try{operationDayRange(recurrence?.startDate as string);}catch{return NextResponse.json({error:"Selecione uma data de início válida para a rotina."},{status:400});}
    }
    if(recurrence?.endDate){try{operationDayRange(recurrence.endDate);}catch{return NextResponse.json({error:"Selecione uma data final válida para a rotina."},{status:400});}if(recurrence.startDate&&recurrence.endDate<recurrence.startDate)return NextResponse.json({error:"O fim da rotina deve ser posterior ao início."},{status:400});}
    if((body.recurrenceType==="CUSTOM"||body.recurrenceType==="WEEKLY"||(body.recurrenceType==="DAILY"&&recurrence?.dailyMode==="CUSTOM_DAYS")) && (!Array.isArray(recurrence?.weekdays)||!recurrence.weekdays.length||recurrence.weekdays.some(day=>!Number.isInteger(day)||Number(day)<0||Number(day)>6)))return NextResponse.json({error:"Selecione dias da semana válidos para a recorrência."},{status:400});
    if(body.recurrenceType==="MONTHLY"&&(!Array.isArray(recurrence?.monthDays)||!recurrence.monthDays.length||recurrence.monthDays.some(day=>!Number.isInteger(day)||Number(day)<1||Number(day)>31)))return NextResponse.json({error:"Selecione dias do mês de 1 a 31 para a recorrência mensal."},{status:400});
    if(typeof body.responsibleId==="string"&&body.responsibleId){
      const responsible=await prisma.organizationMember.findFirst({where:{userId:body.responsibleId,organizationId:member.organizationId,role:{not:"CLIENT"}},select:{userId:true}});
      if(!responsible)return NextResponse.json({error:"Responsável não encontrado nesta organização."},{status:400});
    }


    const type = typeof body.recurrenceType === "string" ? body.recurrenceType : "ONCE";
    if (!["ONCE","DAILY","WEEKLY","MONTHLY","CUSTOM"].includes(type)) return NextResponse.json({error:"Recorrência inválida."},{status:400});
    const team = canonicalTeam(typeof body.team === "string" ? body.team : null);
    if (team && !(await operationTeamCatalog(member.organizationId)).options.includes(team)) return NextResponse.json({error:"Selecione uma equipe da lista."},{status:400});
    const resume = typeof body.resumeConfigurationId === "string" ? body.resumeConfigurationId : null;
    // Serialize schedule creation per organization/client/process, including retries.
    const saved = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operations-reset-" + member.organizationId}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${member.organizationId + ":" + clientId + ":" + processId}))`;
      if(!await tx.operationProcess.findFirst({where:{id:processId,organizationId:member.organizationId,active:true},select:{id:true}}))throw new OperationTimerError("Esta seção foi excluída. Atualize a tabela antes de configurar uma rotina.",409);
      if(await routineClientSuspended(tx,member.organizationId,clientId))throw new OperationTimerError("Reative as rotinas deste cliente antes de marcar atividades.",409);
      const chosen=typeof body.responsibleId === "string" && body.responsibleId ? body.responsibleId : null;
      const auto=standard?await automaticRoutineSchedule(tx,member.organizationId,clientId,process.name,brazilDay(),"18:00",body.confirmWithoutPaymentWindow===true):null;
      if(auto)Object.assign(body,{recurrenceType:auto.recurrenceType,recurrenceData:auto.recurrenceData});
      const responsibleId=auto?chosen||auto.defaultOwner:report?chosen||await defaultReportOwner(tx,member.organizationId,clientId):managerRoutine(process.name)?chosen||await defaultClientManager(tx,member.organizationId,client):chosen||await inheritedOwner(tx,clientId,process.name,true);
      if(automaticRoutine(process.name)&&!responsibleId)throw new OperationTimerError(automaticRoutine(process.name)==="accountingInfo"?"Configure primeiro o responsável do envio de relatório deste cliente.":"Configure primeiro o responsável da conciliação de recebimentos deste cliente.",409);
      const existing = await tx.operationClientProcess.findMany({where:{clientId,processId,active:true,client:{organizationId:member.organizationId}},orderBy:{createdAt:"asc"}});
      if (resume) {
        const configuration = existing.find(row => row.id === resume);
        if (!configuration || routineScheduleKey(configuration.recurrenceType,configuration.recurrenceData) !== routineScheduleKey(type,body.recurrenceData)) return null;
        return {configuration, skipped:false};
      }
      const key = routineScheduleKey(type, body.recurrenceData);
      const same = existing.find(row => routineScheduleKey(row.recurrenceType,row.recurrenceData) === key);
      if (same) return {configuration:same,skipped:true};
      if(standard&&existing.length)return {configuration:existing[0],skipped:true};
      if(report&&existing.length)throw new OperationTimerError("Este cliente já possui uma rotina de envio. Edite a rotina existente para ajustar o cluster.",409);
      const configuration = await tx.operationClientProcess.create({data:{
        clientId,processId,
        responsibleId,
        team:team||operationClientTeam(client),
        recurrenceType:type as never,recurrenceData:({...(body.recurrenceData as Record<string,unknown> || {}),holidayBehavior:routineHolidayBehavior(type,recurrence)}) as never,
        notifyClient:!reconciliation(process.name)&&body.notifyClient !== false,priority:routinePriority(process.name,typeof body.priority === "string" ? body.priority : process.defaultPriority) as never,
        auditEnabled:body.auditEnabled === true,auditRecurrenceData:(body.auditRecurrenceData || null) as never,active:true,
      },include:{client:true,process:true,responsible:true}});
      await fillMissingRoutineOwners(tx,member,clientId,process.name,responsibleId);
      return {configuration,skipped:false};
    },{maxWait:5000,timeout:50000});
    if (!saved) return NextResponse.json({error:"A rotina para retomar não corresponde a este cliente e processo."},{status:409});
    const {configuration} = saved;
    const warning=paymentWindowSource(process.name)?await refreshReceiptWindowsSafely(member,clientId):undefined;
    if (saved.skipped) return NextResponse.json({skipped:true,configurationId:configuration.id,warning});

    const today=brazilDay();
    const requestedStart=typeof recurrence?.startDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(recurrence.startDate)?recurrence.startDate:today;
    const from=new Date((previousBusinessRoutine(type,body.recurrenceData as never)?today:requestedStart>today?requestedStart:today)+"T12:00:00Z");
    let generation;
    try{generation=await generateActivitiesForConfigurationRange(configuration.id, from, addDays(from, 89), member.userId);}
    catch{return NextResponse.json({error:"A rotina foi salva, mas a agenda não terminou de ser gerada. Tente novamente para retomar sem duplicar atividades.",configurationId:configuration.id},{status:503});}
    if(standard)await prisma.operationClientProcess.updateMany({where:{id:configuration.id,active:true,updatedAt:configuration.updatedAt,client:{organizationId:member.organizationId}},data:{recurrenceData:{...(configuration.recurrenceData as Record<string,unknown>||{}),standardCalendarReady:true} as never}});
    return NextResponse.json({ configuration, generation, warning }, { status: 201 });
  } catch (error) {
    if(error instanceof OperationTimerError)return NextResponse.json({error:error.message,...(error.message==="Configure primeiro os dias da agenda de pagamentos deste cliente."?{requiresPaymentWindowConfirmation:true}:{})},{status:error.status});
    if((error as {code?:string})?.code==="P2002")return NextResponse.json({error:"Uma rotina deste processo já foi criada para o cliente. Atualize a lista antes de tentar novamente."},{status:409});
    console.error("Erro ao salvar rotina operacional:", error);
    return NextResponse.json({ error: "Não foi possível salvar a rotina. Tente novamente." }, { status: 500 });
  }
}
