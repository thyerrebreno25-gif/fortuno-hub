import {assistantIsDeleted} from "@/modules/assistant/history";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findAssistantClient, getAssistantMember, listAssistantClients } from "@/modules/assistant/auth";
import { publicHistoryMetadata } from "@/modules/assistant/category-history";
import { historyClientIds, historyUsesNotion, historyRequiredModules, historyScopeClientIds, assistantAccessScope, historyScopeChanged } from "@/modules/assistant/context";
import { getRolePermissions } from "@/modules/permissions/permissions";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const member = await getAssistantMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida ou acesso não autorizado." }, { status: 401 });
  const { id } = await context.params;
  const conversation = await prisma.assistantConversation.findFirst({
    where: { id, organizationId: member.organizationId, userId: member.userId },
    select: {
      id: true,
      title: true,
      clientId: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      client: { select: { id: true, name: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        select: { id: true, role: true, content: true, attachments: true, metadata: true, createdAt: true },
      },
    },
  });
  const deleted=conversation?await assistantIsDeleted(member.organizationId,member.userId,id):false;
  if (!conversation||deleted&&member.role!=="MASTER") return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  if(historyScopeChanged(conversation.messages,assistantAccessScope(member)))return NextResponse.json({error:"O acesso desta conversa foi alterado. Inicie uma nova conversa."},{status:403});
  const scopeIds=historyScopeClientIds(conversation.messages);
  if(scopeIds.length){const available=new Set((await listAssistantClients(member)).map(c=>c.id));if(scopeIds.some(id=>!available.has(id)))return NextResponse.json({error:"Há clientes de uma consulta anterior fora da carteira atual. Inicie uma nova conversa."},{status:403});}
  const currentPermissions=await getRolePermissions(member.organizationId,member.role);
  if(historyRequiredModules(conversation.messages).some(module=>!currentPermissions[module].canView))return NextResponse.json({error:"Seu acesso a uma área consultada nesta conversa foi alterado. Inicie uma nova conversa."},{status:403});
  if (historyUsesNotion(conversation.messages) && !(await getRolePermissions(member.organizationId, member.role)).NOTION.canView) return NextResponse.json({ error: "Seu perfil não tem mais acesso ao conteúdo do Notion desta conversa." }, { status: 403 });
  const clientIds = [...new Set([...(conversation.clientId ? [conversation.clientId] : []), ...historyClientIds(conversation.messages)])];
  for (const clientId of clientIds) {
    if (!await findAssistantClient(member, clientId)) return NextResponse.json({ error: "Um cliente desta conversa não está mais disponível para seu usuário." }, { status: 403 });
  }
  return NextResponse.json({ conversation: { ...conversation,
    status:deleted?"TRASH":conversation.status,
    messages: conversation.messages.map((message) => ({ ...message, metadata: publicHistoryMetadata(message.metadata) })) } });
}

export async function PATCH(request: Request, context: Context) {
  const member = await getAssistantMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida ou acesso não autorizado." }, { status: 401 });
  const { id } = await context.params;
  const current = await prisma.assistantConversation.findFirst({
    where: { id, organizationId: member.organizationId, userId: member.userId },
    select: { id: true },
  });
  if (!current) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  const body = await request.json().catch(() => ({})) as { clientId?: unknown; title?: unknown; archive?: unknown; status?:unknown; restore?:unknown };
  const data: { clientId?: string | null; title?: string; status?: "ARCHIVED"|"ACTIVE" } = {};
  if (body.clientId === null || body.clientId === "") data.clientId = null;
  if (typeof body.clientId === "string" && body.clientId) {
    if (!await findAssistantClient(member, body.clientId)) {
      return NextResponse.json({ error: "Cliente não encontrado ou fora da sua responsabilidade." }, { status: 403 });
    }
    data.clientId = body.clientId;
  }
  if (typeof body.title === "string" && body.title.trim()) data.title = body.title.trim().slice(0, 100);
  if(await assistantIsDeleted(member.organizationId,member.userId,id)){
    if(member.role!=="MASTER"||body.restore!==true)return NextResponse.json({error:"Esta conversa está excluída."},{status:409});
    await prisma.$executeRaw`DELETE FROM "AssistantHistoryTrash" WHERE "conversationId"=${id} AND "organizationId"=${member.organizationId} AND "ownerId"=${member.userId}`;
    data.status="ARCHIVED";
  }
  if (body.archive === true||body.status==="ARCHIVED") data.status = "ARCHIVED";
  if(body.status==="ACTIVE"&&body.restore!==true)data.status="ACTIVE";
  const conversation = await prisma.assistantConversation.update({ where: { id }, data });
  return NextResponse.json({ conversation });
}

export async function DELETE(_request:Request,context:Context){
 const member=await getAssistantMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 if(member.role!=="MASTER")return NextResponse.json({error:"Somente o Master pode excluir o histórico."},{status:403});
 const {id}=await context.params;
 const conversation=await prisma.assistantConversation.findFirst({where:{id,organizationId:member.organizationId,userId:member.userId},select:{id:true}});
 if(!conversation)return NextResponse.json({error:"Conversa não encontrada."},{status:404});
 await prisma.$transaction(async tx=>{
  await tx.assistantConversation.updateMany({where:{id,organizationId:member.organizationId,userId:member.userId},data:{status:"ARCHIVED"}});
  await tx.$executeRaw`INSERT INTO "AssistantHistoryTrash" ("conversationId","organizationId","ownerId","deletedById") VALUES (${id},${member.organizationId},${member.userId},${member.userId}) ON CONFLICT ("conversationId") DO NOTHING`;
 });
 return NextResponse.json({deleted:true,recoverable:true});
}
