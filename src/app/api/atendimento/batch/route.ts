import {redirectUnreadQuery} from "@/modules/atendimento/redirect-unread";
import {emailBoxOwner} from "@/modules/atendimento/email-boxes";
import {emailRoutingClientSelect} from "@/modules/atendimento/email-box-routing";
import {evaluateEmailTriage} from "@/modules/atendimento/routing/triage-engine";
import {emptyTriagePolicy} from "@/modules/atendimento/routing/triage-policy";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServiceCenterMember, getServiceCenterPermission, SERVICE_CENTER_MANAGER_ROLES } from "@/modules/atendimento/auth";
import { emailChannel } from "@/modules/atendimento/email-channel";
import { MAILBOX_ARCHIVE, MAILBOX_TRASH } from "@/modules/atendimento/mailbox-archive";
import { learnEmailSpam } from "@/modules/atendimento/spam";
import { isRelaySender } from "@/modules/atendimento/email-routing-context";

export const maxDuration = 120;
const schema = z.object({
  action: z.enum(["archive", "restore", "trash", "spam", "client", "sector"]),
  ids: z.array(z.string().min(1).max(200)).min(1).max(100).refine(ids => new Set(ids).size === ids.length),
  area:z.enum(["ACCOUNTS_PAYABLE","ACCOUNTS_RECEIVABLE"]).optional(),
  clientId: z.string().min(1).max(200).optional(),
});
class BatchError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function POST(request: Request) {
  const member = await getServiceCenterMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  const permission = await getServiceCenterPermission(member.organizationId, member.role);
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Selecione de 1 a 100 e-mails diferentes e uma ação válida." }, { status: 400 });
  const { action, ids, clientId, area } = input.data;
  const canManage = permission.canManage || SERVICE_CENTER_MANAGER_ROLES.has(member.role);
  if (!permission.canView || (action === "trash" ? !permission.canDelete : !permission.canEdit) || (action === "client" && !canManage)) {
    return NextResponse.json({ error: "Seu perfil não pode realizar esta ação nos e-mails." }, { status: 403 });
  }
  if (action === "client" && !clientId) return NextResponse.json({ error: "Selecione o cliente de destino." }, { status: 400 });
  if(action==="sector"&&!area)return NextResponse.json({error:"Escolha A pagar ou A receber."},{status:400});
  try {
    const tickets = await prisma.$transaction(async tx => {
      const client = action === "client" ? await tx.client.findFirst({
        where: { id: clientId, organizationId: member.organizationId, active: true },
        select: emailRoutingClientSelect,
      }) : null;
      if (action === "client" && !client) throw new BatchError("Cliente não encontrado ou inativo nesta organização.", 400);
      const where = { id: { in: [...ids].sort() }, organizationId: member.organizationId, ...emailChannel, ...(!canManage ? { assignedToId: member.userId } : {}) };
      // Lock the scoped rows before reading their markers. An unavailable ID
      // rolls back the whole batch; repeated requests cannot add duplicate markers.
      const locked = await tx.serviceTicket.updateMany({ where, data: { updatedAt: new Date() } });
      if (locked.count !== ids.length) throw new BatchError("Algum e-mail não está mais disponível ou não pertence à sua caixa. Atualize a lista e revise a seleção.", 409);
      const rows = await tx.serviceTicket.findMany({ where, select: {
        id: true, status: true, clientId: true, senderEmail: true, senderName: true,subject:true,snippet:true,routingArea:true,
        messages:{where:{direction:"INBOUND"},orderBy:{receivedAt:"desc"},take:1,select:{textBody:true,htmlBody:true}},
        history: { where: { type: { in: [MAILBOX_ARCHIVE, MAILBOX_TRASH] } }, select: { type: true } },
      } });
      if (rows.length !== ids.length) throw new BatchError("A seleção mudou. Atualize a lista e tente novamente.", 409);
      if (action !== "restore" && action !== "trash" && rows.some(row => row.history.some(h => h.type === MAILBOX_TRASH))) {
        throw new BatchError("Restaure os e-mails da Lixeira antes de realizar esta ação.", 409);
      }
      if (action === "archive" || action === "trash") {
        const type = action === "archive" ? MAILBOX_ARCHIVE : MAILBOX_TRASH;
        const fresh = rows.filter(row => !row.history.some(h => h.type === type));
        if (fresh.length) await tx.serviceTicketHistory.createMany({ data: fresh.map(row => ({
          ticketId: row.id, userId: member.userId, type,
          message: action === "archive" ? "E-mail arquivado no Hub. Original no Gmail preservado." : "E-mail movido para a Lixeira do Hub. Original no Gmail preservado.",
        })) });
      } else if (action === "restore") {
        const fromTrash = rows.filter(row => row.history.some(h => h.type === MAILBOX_TRASH));
        const fromArchive = rows.filter(row => !row.history.some(h => h.type === MAILBOX_TRASH) && row.history.some(h => h.type === MAILBOX_ARCHIVE));
        for (const [type, group] of [[MAILBOX_TRASH, fromTrash], [MAILBOX_ARCHIVE, fromArchive]] as const) {
          if (!group.length) continue;
          await tx.serviceTicketHistory.updateMany({ where: { ticketId: { in: group.map(row => row.id) }, type }, data: { type: type === MAILBOX_TRASH ? "MAILBOX_TRASH_RESTORED" : "MAILBOX_RESTORED" } });
          await tx.serviceTicketHistory.createMany({ data: group.map(row => ({ ticketId: row.id, userId: member.userId, type: "MAILBOX_RESTORE_ACTION", message: "E-mail restaurado na pasta anterior.", metadata: { from: type } })) });
        }
      } else if (action === "spam") {
        await tx.serviceTicketHistory.updateMany({ where: { ticketId: { in: ids }, type: MAILBOX_ARCHIVE }, data: { type: "MAILBOX_RESTORED", message: "E-mail retirado de Arquivados ao mover para Spam." } });
        await tx.serviceTicket.updateMany({ where, data: { status: "SPAM", isSpam: true, resolvedAt: null } });
        const changed = rows.filter(row => row.status !== "SPAM");
        if (changed.length) await tx.serviceTicketHistory.createMany({ data: changed.map(row => ({ ticketId: row.id, userId: member.userId, type: "STATUS_CHANGED", message: "E-mail marcado como Spam.", metadata: { previousStatus: row.status, status: "SPAM" } })) });
      } else if(action==="sector"&&area){
        if(rows.some(row=>!row.clientId))throw new BatchError("Identifique o cliente dos e-mails sem cliente antes de transferir para A pagar ou A receber.",400);
        if(rows.some(row=>row.status==="RESOLVED"||row.status==="SPAM"))throw new BatchError("Selecione apenas tickets abertos. Reabra ou retire do Spam antes de transferir.",400);
        const clients=await tx.client.findMany({where:{id:{in:[...new Set(rows.map(row=>row.clientId!))]},organizationId:member.organizationId,active:true},select:emailRoutingClientSelect});
        if(clients.length!==new Set(rows.map(row=>row.clientId)).size)throw new BatchError("Algum cliente está inativo ou indisponível.",409);
        const ownerIds=[...new Set(clients.map(c=>emailBoxOwner(c,area)).filter((id):id is string=>Boolean(id)))];
        const staff=await tx.organizationMember.findMany({where:{organizationId:member.organizationId,userId:{in:ownerIds},active:true,role:{not:"CLIENT"}},select:{userId:true}});
        const active=new Set(staff.map(m=>m.userId));
        for(const target of clients){
          const group=rows.filter(row=>row.clientId===target.id),groupIds=group.map(row=>row.id),owner=emailBoxOwner(target,area),assignedToId=owner&&active.has(owner)?owner:null;
          await tx.serviceTicket.updateMany({where:{...where,id:{in:groupIds}},data:{routingArea:area,routingSquad:target.serviceSquad,assignedToId,assignedAt:assignedToId?new Date():null}});
          await tx.$executeRaw(redirectUnreadQuery(member.organizationId,groupIds,assignedToId));
          await tx.serviceTicketHistory.createMany({data:group.map(row=>({ticketId:row.id,userId:member.userId,type:"ROUTING_CHANGED",message:"Ticket transferido em lote para "+(area==="ACCOUNTS_PAYABLE"?"A pagar":"A receber")+" e marcado como não lido.",metadata:{clientId:target.id,previousArea:row.routingArea,area,assignedToId}}))});
        }
      } else if (client) {
        const owners=[client.payableResponsibleId,client.receivableResponsibleId,client.operationLeaderId,client.generalResponsibleId].filter((id):id is string=>Boolean(id));
        const members=await tx.organizationMember.findMany({where:{organizationId:member.organizationId,userId:{in:owners},active:true,role:{not:"CLIENT"}},select:{userId:true}});
        const active=new Set(members.map(row=>row.userId));
        const routed=rows.map(row=>{const message=row.messages?.[0],area=evaluateEmailTriage({senderEmail:row.senderEmail,subject:row.subject||"",textBody:message?.textBody||row.snippet||"",htmlBody:message?.htmlBody||""},[],[],emptyTriagePolicy).area,owner=emailBoxOwner(client,area);return {row,area,assignedToId:owner&&active.has(owner)?owner:null};});
        for(const area of [...new Set(routed.map(item=>item.area))]){const group=routed.filter(item=>item.area===area),assignedToId=group[0].assignedToId;await tx.serviceTicket.updateMany({where:{...where,id:{in:group.map(item=>item.row.id)}},data:{clientId:client.id,routingSquad:client.serviceSquad,routingArea:area,assignedToId,assignedAt:assignedToId?new Date():null}});await tx.$executeRaw(redirectUnreadQuery(member.organizationId,group.map(item=>item.row.id),assignedToId));}
        await tx.serviceTicketHistory.createMany({data:routed.map(({row,area,assignedToId})=>({ticketId:row.id,userId:member.userId,type:"CLIENT_CHANGED",message:"Cliente identificado e ticket direcionado à caixa financeira.",metadata:{clientId:client.id,previousClientId:row.clientId,area,assignedToId}}))});
      }
      return rows;
    }, { maxWait: 5000, timeout: 20000 });
    let warning: string | undefined;
    let relatedSpam = 0;
    if (action === "spam" && canManage) {
      // A shared forwarding mailbox can hide different original senders.
      // Deduplicate direct senders only; inspect each relay's original message.
      const senders = new Map(tickets.map(ticket => [JSON.stringify([ticket.senderEmail, isRelaySender(ticket.senderEmail) ? ticket.id : null]), ticket]));
      for (const ticket of senders.values()) {
        try { relatedSpam += (await learnEmailSpam(member.organizationId, member.userId, ticket)).changed; }
        catch { warning = "Os selecionados foram marcados como Spam, mas algumas regras para os próximos e-mails não puderam ser salvas."; }
      }
    }
    return NextResponse.json({ count: tickets.length, action, relatedSpam, warning }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof BatchError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Não foi possível confirmar a ação. Atualize a lista antes de tentar novamente; sua seleção foi preservada." }, { status: 503 });
  }
}
