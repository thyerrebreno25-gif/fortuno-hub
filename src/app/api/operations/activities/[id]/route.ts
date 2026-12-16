import {blockOperationActivities} from "@/modules/operations/block-server";
import {reconciliation} from "@/modules/operations/routine-policy";
import {cancelDisregardNotices} from "@/modules/operations/disregard-cancel";
import {editOperationActivity} from "@/modules/operations/activity-edit-server";
import {activityEditSchema} from "@/modules/operations/edit-model";
import {requestDisregard} from "@/modules/operations/disregard-server";
import {pendingDisregard} from "@/modules/operations/disregard-policy";
import {OperationTimerError} from "@/modules/operations/timer-server";
import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getOperationMember,canManageOperations } from "@/modules/operations/auth";
import { activityInclude, createEvent } from "@/modules/operations/activity";
import { sendOperationCompletionEmail } from "@/modules/operations/email";

type Context = { params: Promise<{ id: string }> };

type Member = NonNullable<Awaited<ReturnType<typeof getOperationMember>>>;

async function finalizeActivity(id: string, member: Member, note?: string | null) {
  const outcome=await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operation-timer:"+member.userId}))`;
    await tx.$queryRaw`SELECT id FROM "OperationActivity" WHERE id=${id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
    const current=await tx.operationActivity.findFirst({where:{id,organizationId:member.organizationId,deletedAt:null},include:activityInclude});
    if(!current)return {error:"Atividade não encontrada.",status:404} as const;
    if(!canManageOperations(member.role)&&current.responsibleId!==member.userId)return {error:"Você só pode concluir as atividades atribuídas a você.",status:403} as const;
    if(pendingDisregard(current.disregardReview))return {error:"Aguarde a decisão do gestor sobre a desconsideração.",status:409} as const;
    if(current.status==="COMPLETED")return {activity:current,alreadyCompleted:true} as const;
    if(current.status==="DISREGARDED")return {error:"Esta atividade foi desconsiderada.",status:409} as const;
    const missing=current.checklistItems.filter(item=>item.mandatory&&!item.completed&&!item.disregardedAt);
    if(missing.length)return {error:`Conclua os itens obrigatórios: ${missing.map(item=>item.title).join(", ")}`,status:400} as const;
    if(current.process.requiresAttachment&&!current.attachments.length)return {error:"Esta atividade exige pelo menos um anexo.",status:400} as const;
    const missingFiles=current.checklistItems.filter(item=>item.mandatory&&item.requiresAttachment&&!item.disregardedAt&&!current.attachments.some(file=>file.checklistItemId===item.id));
    if(missingFiles.length)return {error:`Anexe os arquivos obrigatórios: ${missingFiles.map(item=>item.title).join(", ")}`,status:400} as const;
    const completedAt=new Date(),openEntries=await tx.operationTimeEntry.findMany({where:{activityId:id,endedAt:null}});
    for(const entry of openEntries)await tx.operationTimeEntry.updateMany({where:{id:entry.id,endedAt:null},data:{endedAt:completedAt,seconds:Math.max(0,Math.floor((+completedAt-+entry.startedAt)/1000))}});
    if(openEntries.length)await tx.operationEvent.create({data:{activityId:id,userId:member.userId,type:"PAUSED",message:"Cronômetro encerrado automaticamente na conclusão da atividade."}});
    await tx.operationActivity.update({where:{id},data:{status:"COMPLETED",completedAt,completionNote:note?.trim()||null}});
    await tx.operationEvent.create({data:{activityId:id,userId:member.userId,type:"COMPLETED",message:`${member.user.name||member.user.email} concluiu a atividade.`}});
    return {activity:await tx.operationActivity.findUnique({where:{id},include:activityInclude}),alreadyCompleted:false} as const;
  });
  if("error" in outcome)return outcome;
  if(outcome.alreadyCompleted)return {activity:outcome.activity} as const;
  const fresh=outcome.activity;if(!fresh)return {error:"Atividade não encontrada.",status:404} as const;
  const completedAt=fresh.completedAt!;
  const recipients = [fresh.client.operationalEmail, ...(fresh.client.operationalEmailCc || "").split(",")]
    .map((value) => value?.trim()).filter(Boolean) as string[];
  const totalSeconds = fresh.timeEntries.reduce((sum, entry) => sum + Number(entry.seconds || 0), 0);
  const shouldNotify = !reconciliation(fresh.process.name) && !reconciliation(fresh.title) && (fresh.clientProcess ? fresh.clientProcess.notifyClient : fresh.process.notifyClient);

  if(shouldNotify)after(async()=>{
  if (shouldNotify && recipients.length) {
    const mail = await sendOperationCompletionEmail({
      to: recipients,
      activityId: id,
      organizationId: member.organizationId,
      documents: fresh.attachments.map(attachment=>({name:attachment.name,storagePath:attachment.storagePath})),
      title: fresh.title,
      clientName: fresh.client.name,
      responsibleName: fresh.responsible?.name || fresh.responsible?.email || member.user.name || member.user.email,
      completedAt,
      totalSeconds,
      checklistDone: fresh.checklistItems.filter((item) => item.completed).length,
      checklistTotal: fresh.checklistItems.length,
      files: fresh.attachments.map((attachment) => attachment.name),
      note: fresh.completionNote,
    });
    await prisma.operationActivity.update({
      where: { id },
      data: { emailStatus: mail.sent ? "SENT" : "FAILED", emailSentAt: mail.sent ? new Date() : null },
    });
    await createEvent(id, member.userId, mail.sent ? "EMAIL_SENT" : "EMAIL_FAILED", mail.sent
      ? `E-mail de conclusão enviado para ${recipients.join(", ")}.`
      : `Falha ao enviar e-mail: ${mail.reason}`);
  } else if (shouldNotify && !recipients.length) {
    await prisma.operationActivity.update({ where: { id }, data: { emailStatus: "NO_RECIPIENT" } });
    await createEvent(id, member.userId, "EMAIL_FAILED", "Atividade concluída, mas o cliente não possui e-mail operacional cadastrado.");
  }

  });

  return {activity: fresh} as const;
}

export async function GET(_: Request, context: Context) {
  const member = await getOperationMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  const { id } = await context.params;
  const activity = await prisma.operationActivity.findFirst({ where: { id, organizationId: member.organizationId, deletedAt: null }, include: activityInclude });
  return activity ? NextResponse.json({ activity }) : NextResponse.json({ error: "Atividade não encontrada." }, { status: 404 });
}

export async function PATCH(request: Request, context: Context) {
  const member = await getOperationMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  const { id } = await context.params;
  if(member.canEdit===false)return NextResponse.json({error:"Sem permissão para alterar atividades."},{status:403});
  const body = (await request.json()) as Record<string, unknown>;
  const current = await prisma.operationActivity.findFirst({ where: { id, organizationId: member.organizationId, deletedAt: null }, include: activityInclude });
  if (!current) return NextResponse.json({ error: "Atividade não encontrada." }, { status: 404 });

  if(pendingDisregard(current.disregardReview)&&body.action!=="comment"&&!(body.action==="status"&&body.status==="DISREGARDED"))return NextResponse.json({error:"A atividade aguarda aprovação do gestor."},{status:409});

  if(body.action==="edit"){
    const input=activityEditSchema.safeParse(body);if(!input.success)return NextResponse.json({error:input.error.issues[0]?.message||"Confira os dados da atividade."},{status:400});
    try{return NextResponse.json({activity:await editOperationActivity(member,id,input.data)});}catch(error){return NextResponse.json({error:error instanceof OperationTimerError?error.message:"Não foi possível editar a atividade."},{status:error instanceof OperationTimerError?error.status:500});}
  }
  if (body.action === "checklist") {
    const item = current.checklistItems.find((row) => row.id === body.itemId);
    if (!item) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
    const completed = Boolean(body.completed);
    const comment = typeof body.comment === "string" ? body.comment : item.comment;
    if (completed && item.requiresComment && !String(comment || "").trim()) {
      return NextResponse.json({ error: "Este item exige comentário." }, { status: 400 });
    }
    await prisma.operationChecklistItem.update({
      where: { id: item.id },
      data: { completed, completedAt: completed ? new Date() : null, completedById: completed ? member.userId : null, comment },
    });
    await createEvent(id, member.userId, completed ? "CHECKLIST_COMPLETED" : "CHECKLIST_REOPENED",
      `${member.user.name || member.user.email} ${completed ? "concluiu" : "reabriu"} o checklist “${item.title}”.`);

    if (completed && body.autoComplete !== false) {
      const fresh = await prisma.operationActivity.findUnique({ where: { id }, include: activityInclude });
      const allMandatoryDone = fresh?.checklistItems.filter((row) => row.mandatory).every((row) => row.completed || Boolean(row.disregardedAt));
      if (fresh && allMandatoryDone && fresh.status !== "COMPLETED") {
        const result = await finalizeActivity(id, member, fresh.completionNote);
        if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json({ activity: result.activity, autoCompleted: true });
      }
    }
  } else if (body.action === "disregardChecklist") {
    const item = current.checklistItems.find((row) => row.id === body.itemId);
    if (!item) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
    if (!item.allowDisregard) return NextResponse.json({ error: "Este documento não pode ser desconsiderado." }, { status: 400 });
    const reason = String(body.reason || "").trim();

    await prisma.operationChecklistItem.update({
      where: { id: item.id },
      data: { completed: false, completedAt: null, completedById: null, disregardedAt: new Date(), disregardedById: member.userId, disregardReason: reason || null },
    });
    await createEvent(id, member.userId, "CHECKLIST_DISREGARDED", `${member.user.name || member.user.email} desconsiderou o documento “${item.title}”.`, { reason, itemId: item.id });
  } else if (body.action === "restoreChecklist") {
    const item = current.checklistItems.find((row) => row.id === body.itemId);
    if (!item) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
    await prisma.operationChecklistItem.update({ where: { id: item.id }, data: { disregardedAt: null, disregardedById: null, disregardReason: null } });
    await createEvent(id, member.userId, "CHECKLIST_REOPENED", `${member.user.name || member.user.email} reabriu o documento “${item.title}”.`);
  } else if (body.action === "comment") {
    const content = String(body.content || "").trim();
    if (!content) return NextResponse.json({ error: "Escreva um comentário." }, { status: 400 });
    await prisma.operationComment.create({ data: { activityId: id, userId: member.userId, content } });
    await createEvent(id, member.userId, "COMMENT_ADDED", `${member.user.name || member.user.email} adicionou um comentário.`);
  } else if (body.action === "status") {
    const status = String(body.status || "");
    const reason = String(body.reason || "").trim();
    if(status==="DISREGARDED"){
      try{await requestDisregard(member,id,reason);return NextResponse.json({activity:await prisma.operationActivity.findUnique({where:{id},include:activityInclude}),pendingApproval:true});}
      catch(error){return NextResponse.json({error:error instanceof OperationTimerError?error.message:"Não foi possível solicitar aprovação."},{status:error instanceof OperationTimerError?error.status:500});}
    }
    if(!["OPEN","BLOCKED"].includes(status))return NextResponse.json({error:"Use os controles de cronômetro ou conclusão para alterar essa situação."},{status:400});
    if(status==='BLOCKED'){
      try{await blockOperationActivities(member,[{id,updatedAt:current.updatedAt.toISOString()}],reason);return NextResponse.json({activity:await prisma.operationActivity.findUnique({where:{id},include:activityInclude})});}
      catch(error){return NextResponse.json({error:error instanceof OperationTimerError?error.message:'Não foi possível salvar o impedimento e seu histórico.'},{status:error instanceof OperationTimerError?error.status:500});}
    }
    await prisma.operationActivity.update({
      where: { id },
      data: {
        status: status as "OPEN" | "IN_PROGRESS" | "PAUSED" | "BLOCKED" | "COMPLETED" | "DISREGARDED",
        blockedReason: status === "BLOCKED" ? reason : current.blockedReason,
        disregardedReason: status === "DISREGARDED" ? reason || null : current.disregardedReason,
      },
    });
    await createEvent(id, member.userId, status === "BLOCKED" ? "BLOCKED" : status === "DISREGARDED" ? "DISREGARDED" : "STATUS_CHANGED",
      `${member.user.name || member.user.email} alterou o status para ${status}.`, { reason });
  } else if (body.action === "complete") {
    const result = await finalizeActivity(id, member, String(body.note || ""));
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ activity: result.activity });
  }

  return NextResponse.json({ activity: await prisma.operationActivity.findUnique({ where: { id }, include: activityInclude }) });
}


export async function DELETE(request: Request, context: Context) {
  const member = await getOperationMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  if (!["MASTER", "ADMIN", "MANAGER"].includes(member.role)||member.canEdit===false) {
    return NextResponse.json(
      { error: "Seu perfil não possui permissão para excluir atividades." },
      { status: 403 },
    );
  }
  const { id } = await context.params;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const reason = String(body.reason || "").trim();
  if (reason.length < 5) return NextResponse.json({ error: "Informe uma justificativa com pelo menos 5 caracteres." }, { status: 400 });
  const activity = await prisma.operationActivity.findFirst({ where: { id, organizationId: member.organizationId, deletedAt: null } });
  if (!activity) return NextResponse.json({ error: "Atividade não encontrada." }, { status: 404 });
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "OperationActivity" WHERE id=${id} AND "organizationId"=${member.organizationId} FOR UPDATE`;
    const fresh=await tx.operationActivity.findFirst({where:{id,organizationId:member.organizationId,deletedAt:null}});
    if(!fresh)return;
    await cancelDisregardNotices(tx,member.organizationId,[fresh],now);
    const openEntries = await tx.operationTimeEntry.findMany({ where: { activityId: id, endedAt: null } });
    for (const entry of openEntries) {
      await tx.operationTimeEntry.update({ where: { id: entry.id }, data: { endedAt: now, seconds: Math.max(1, Math.floor((now.getTime() - entry.startedAt.getTime()) / 1000)) } });
    }
    await tx.operationEvent.create({ data: { activityId: id, userId: member.userId, type: "ACTIVITY_DELETED", message: `${member.user.name || member.user.email} excluiu a atividade.`, metadata: { reason } } });
    await tx.operationActivity.update({ where: { id }, data: { deletedAt: now, deletedById: member.userId, deletionReason: reason } });
  });
  return NextResponse.json({ message: "Atividade excluída com sucesso." });
}
