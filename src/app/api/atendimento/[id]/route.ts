import {redirectUnreadQuery} from "@/modules/atendimento/redirect-unread";
import {emailBoxes,emailBox} from "@/modules/atendimento/email-boxes";
import {emailBoxAssignee,emailRoutingClientSelect} from "@/modules/atendimento/email-box-routing";
import {evaluateEmailTriage} from "@/modules/atendimento/routing/triage-engine";
import {emptyTriagePolicy} from "@/modules/atendimento/routing/triage-policy";
import {routingFromStoredMessage,isRelaySender} from "@/modules/atendimento/email-routing-context";
import {learnEmailSpam,forgetEmailSpam} from "@/modules/atendimento/spam";
import { emailChannel } from "@/modules/atendimento/email-channel";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getServiceCenterMember,
  getServiceCenterPermission,
  SERVICE_CENTER_MANAGER_ROLES,
} from "@/modules/atendimento/auth";

type Context = { params: Promise<{ id: string }> };

async function getTicket(id: string, organizationId: string) {
  return prisma.serviceTicket.findFirst({
    where: { id, organizationId, ...emailChannel },
    include: {
      client: { select: { id: true, name: true } },
      assignedTo: {
        select: { id: true, name: true, email: true },
      },
      messages: {
        orderBy: { receivedAt: "asc" },
        include: { attachments: true },
      },
      history: {
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });
}

export async function GET(_request: Request, context: Context) {
  const member = await getServiceCenterMember();

  if (!member) {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  const permission = await getServiceCenterPermission(
    member.organizationId,
    member.role,
  );

  if (!permission.canView) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await context.params;
  const ticket = await getTicket(id, member.organizationId);

  return ticket
    ? NextResponse.json({ ticket })
    : NextResponse.json(
        { error: "Chamado não encontrado." },
        { status: 404 },
      );
}

export async function PATCH(request: Request, context: Context) {
  const member = await getServiceCenterMember();

  if (!member) {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  const permission = await getServiceCenterPermission(
    member.organizationId,
    member.role,
  );

  if (!permission.canEdit) {
    return NextResponse.json(
      { error: "Sem permissão para atualizar chamados." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  const current = await prisma.serviceTicket.findFirst({
    where: { id, organizationId: member.organizationId, ...emailChannel },
  });

  if (!current) {
    return NextResponse.json(
      { error: "Chamado não encontrado." },
      { status: 404 },
    );
  }

  const body = (await request.json()) as Record<string, unknown>;
  const action = String(body.action || "");
  let notice:string|undefined;
  let warning:string|undefined;
  const canManage =
    permission.canManage ||
    SERVICE_CENTER_MANAGER_ROLES.has(member.role);

  if (!canManage && current.assignedToId !== member.userId) return NextResponse.json({error:"Somente a gestão pode direcionar e-mails sem responsável ou de outro colaborador."},{status:403});

  if (action === "rememberSender") {
    if(!canManage || !current.clientId) return NextResponse.json({error:"Selecione o cliente e solicite à gestão o vínculo do remetente."},{status:403});
    const original=await prisma.serviceMessage.findFirst({where:{ticketId:id,direction:"INBOUND"},orderBy:{createdAt:"desc"}});
    const email=(original?routingFromStoredMessage(original).senderEmail:current.senderEmail).trim().toLowerCase();
    if(isRelaySender(email))return NextResponse.json({error:"Este endereço é compartilhado. Use a identificação pelo destinatário original, razão social ou CNPJ."},{status:400});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({error:"Remetente inválido."},{status:400});
    await prisma.$transaction([prisma.clientEmailIdentity.upsert({where:{clientId_normalizedEmail:{clientId:current.clientId,normalizedEmail:email}},create:{clientId:current.clientId,email,normalizedEmail:email,label:"Confirmado na Central de e-mails"},update:{active:true}}),prisma.serviceTicketHistory.create({data:{ticketId:id,userId:member.userId,type:"EMAIL_IDENTITY_CONFIRMED",message:"Remetente confirmado como referência para o cliente.",metadata:{clientId:current.clientId,email}}})]);
  } else if (action === "assign") {
    let assignedToId =
      typeof body.assignedToId === "string" && body.assignedToId
        ? body.assignedToId
        : null;

    if (!canManage) assignedToId = member.userId;

    if (assignedToId) {
      const membership = await prisma.organizationMember.findFirst({
        where: {
          organizationId: member.organizationId,
          userId: assignedToId,
        },
      });

      if (!membership) {
        return NextResponse.json(
          { error: "Responsável inválido." },
          { status: 400 },
        );
      }
    }

    await prisma.$transaction([
      prisma.serviceTicket.update({
        where: { id },
        data: {
          assignedToId,
          assignedAt: assignedToId ? new Date() : null,
          status: assignedToId && current.status === "NEW" ? "IN_PROGRESS" : current.status,
        },
      }),
      prisma.serviceTicketHistory.create({
        data: {
          ticketId: id,
          userId: member.userId,
          type: "ASSIGNED",
          message: assignedToId
            ? assignedToId === member.userId
              ? "Chamado assumido pelo colaborador."
              : "Chamado reatribuído."
            : "Responsável removido do chamado.",
          metadata: { assignedToId },
        },
      }),
    ]);
  } else if (action === "box") {
    if(!current.clientId||!emailBoxes.some(box=>box.value===body.box))return NextResponse.json({error:"Selecione uma caixa válida de um cliente identificado."},{status:400});
    const client=await prisma.client.findFirst({where:{id:current.clientId,organizationId:member.organizationId,active:true},select:emailRoutingClientSelect});
    if(!client)return NextResponse.json({error:"Cliente indisponível."},{status:400});
    const box=emailBoxes.find(box=>box.value===body.box)!.value;
    const area=box==="SUPERVISION"?"GENERAL":box;
    const assignedToId=await emailBoxAssignee(member.organizationId,client,area);
    await prisma.$transaction([prisma.serviceTicket.update({where:{id},data:{routingArea:area,assignedToId,assignedAt:assignedToId?new Date():null}}),prisma.serviceTicketHistory.create({data:{ticketId:id,userId:member.userId,type:"EMAIL_BOX_CHANGED",message:"Ticket direcionado para a caixa do cliente.",metadata:{previousArea:current.routingArea,area:box,assignedToId}}}),prisma.$executeRaw(redirectUnreadQuery(member.organizationId,[id],assignedToId))]);
  } else if (action === "client") {
    if(!canManage)return NextResponse.json({error:"Apenas gestão pode alterar o cliente."},{status:403});
    const clientId=typeof body.clientId==="string"&&body.clientId?body.clientId:null;
    const client=clientId?await prisma.client.findFirst({where:{id:clientId,organizationId:member.organizationId,active:true},select:emailRoutingClientSelect}):null;
    if(clientId&&!client)return NextResponse.json({error:"Cliente inválido."},{status:400});
    const original=await prisma.serviceMessage.findFirst({where:{ticketId:id,direction:"INBOUND"},orderBy:{receivedAt:"desc"}});
    const area=evaluateEmailTriage({senderEmail:current.senderEmail,subject:current.subject,textBody:original?.textBody||current.snippet||"",htmlBody:original?.htmlBody||""},[],[],emptyTriagePolicy).area;
    const assignedToId=client?await emailBoxAssignee(member.organizationId,client,area):null;
    await prisma.$transaction([prisma.serviceTicket.update({where:{id},data:{clientId,routingSquad:client?.serviceSquad||null,routingArea:area,assignedToId,assignedAt:assignedToId?new Date():null}}),prisma.serviceTicketHistory.create({data:{ticketId:id,userId:member.userId,type:"CLIENT_CHANGED",message:"Cliente identificado e ticket direcionado à caixa financeira.",metadata:{clientId,box:emailBox(area),assignedToId}}}),prisma.$executeRaw(redirectUnreadQuery(member.organizationId,[id],assignedToId))]);
  } else if (action === "status") {
    const status = String(body.status || "");
    const valid = [
      "NEW",
      "IN_PROGRESS",
      "WAITING_CUSTOMER",
      "WAITING_INTERNAL",
      "RESOLVED",
      "SPAM",
    ];

    if (!valid.includes(status)) {
      return NextResponse.json(
        { error: "Status inválido." },
        { status: 400 },
      );
    }

    if (
      current.assignedToId &&
      current.assignedToId !== member.userId &&
      !canManage
    ) {
      return NextResponse.json(
        { error: "Este chamado está atribuído a outro colaborador." },
        { status: 403 },
      );
    }

    const selfAssign =
      !current.assignedToId && status !== "SPAM";

    await prisma.$transaction([
      prisma.serviceTicket.update({
        where: { id },
        data: {
          status: status as
            | "NEW"
            | "IN_PROGRESS"
            | "WAITING_CUSTOMER"
            | "WAITING_INTERNAL"
            | "RESOLVED"
            | "SPAM",
          isSpam: status === "SPAM",
          resolvedAt: status === "RESOLVED" ? new Date() : null,
          assignedToId: selfAssign
            ? member.userId
            : current.assignedToId,
          assignedAt: selfAssign
            ? new Date()
            : current.assignedAt,
        },
      }),
      prisma.serviceTicketHistory.create({
        data: {
          ticketId: id,
          userId: member.userId,
          type: "STATUS_CHANGED",
          message: `Status alterado para ${status}.`,
          metadata: { previousStatus: current.status, status },
        },
      }),
    ]);
    if(canManage&&status==="SPAM"){try{const result=await learnEmailSpam(member.organizationId,member.userId,{id:current.id,senderEmail:current.senderEmail,senderName:current.senderName});notice=result.learned?"Remetente bloqueado no Hub. "+result.changed+" outro(s) e-mail(s) movido(s) para Spam; os próximos seguirão a mesma regra.":"E-mail movido para Spam. O remetente é compartilhado ou genérico e não foi bloqueado por inteiro.";}catch{warning="O e-mail foi movido para Spam, mas não foi possível salvar a regra para os demais. Tente novamente.";}}
    if(canManage&&current.status==="SPAM"&&status!=="SPAM"){try{await forgetEmailSpam(member.organizationId,{id:current.id,senderEmail:current.senderEmail,senderName:current.senderName});}catch{warning="O e-mail voltou à caixa, mas não foi possível desativar a regra do remetente. Tente novamente.";}}
  } else if (action === "priority") {
    const priority = String(body.priority || "");

    if (!["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(priority)) {
      return NextResponse.json(
        { error: "Prioridade inválida." },
        { status: 400 },
      );
    }

    await prisma.serviceTicket.update({
      where: { id },
      data: {
        priority: priority as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
      },
    });
  } else if (action === "note") {
    const content = String(body.content || "").trim();

    if (!content) {
      return NextResponse.json(
        { error: "Escreva uma observação." },
        { status: 400 },
      );
    }

    const now = new Date();

    await prisma.$transaction([
      prisma.serviceMessage.create({
        data: {
          ticketId: id,
          direction: "INTERNAL",
          fromName: member.user.name || member.user.email,
          fromEmail: member.user.email,
          textBody: content,
          receivedAt: now,
        },
      }),
      prisma.serviceTicket.update({
        where: { id },
        data: { lastMessageAt: now },
      }),
      prisma.serviceTicketHistory.create({
        data: {
          ticketId: id,
          userId: member.userId,
          type: "INTERNAL_NOTE",
          message: "Observação interna adicionada.",
        },
      }),
    ]);
  } else {
    return NextResponse.json(
      { error: "Ação inválida." },
      { status: 400 },
    );
  }

  return NextResponse.json({
    notice,warning,ticket: await getTicket(id, member.organizationId),
  });
}
