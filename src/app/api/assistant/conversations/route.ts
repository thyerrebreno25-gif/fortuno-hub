import {deletedAssistantIds} from "@/modules/assistant/history";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findAssistantClient, getAssistantMember } from "@/modules/assistant/auth";

export async function POST(request: Request) {
  const member = await getAssistantMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida ou acesso não autorizado." }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { clientId?: unknown; title?: unknown };
  const clientId = typeof body.clientId === "string" && body.clientId ? body.clientId : null;
  if (clientId && !await findAssistantClient(member, clientId)) {
    return NextResponse.json({ error: "Cliente não encontrado ou fora da sua responsabilidade." }, { status: 403 });
  }
  const title = typeof body.title === "string" && body.title.trim()
    ? body.title.trim().slice(0, 100)
    : "Nova conversa";
  const conversation = await prisma.assistantConversation.create({
    data: { organizationId: member.organizationId, userId: member.userId, clientId, title },
    select: { id: true, title: true, clientId: true, status:true, createdAt: true, updatedAt: true },
  });
  return NextResponse.json({ conversation }, { status: 201 });
}

export async function GET(request:Request){
 const member=await getAssistantMember();if(!member)return NextResponse.json({error:"Sessão inválida."},{status:401});
 const view=new URL(request.url).searchParams.get("status")||"ACTIVE";
 if(!["ACTIVE","ARCHIVED","TRASH"].includes(view))return NextResponse.json({error:"Situação inválida."},{status:400});
 if(view==="TRASH"&&member.role!=="MASTER")return NextResponse.json({error:"Somente o Master acessa históricos excluídos."},{status:403});
 const deleted=await deletedAssistantIds(member.organizationId,member.userId);
 const conversations=await prisma.assistantConversation.findMany({where:{organizationId:member.organizationId,userId:member.userId,...(view==="TRASH"?{id:{in:deleted}}:{status:view as "ACTIVE"|"ARCHIVED",id:{notIn:deleted}})},orderBy:{updatedAt:"desc"},take:100,select:{id:true,title:true,clientId:true,status:true,createdAt:true,updatedAt:true,client:{select:{name:true}}}});
 return NextResponse.json({conversations:conversations.map(c=>({...c,status:view==="TRASH"?"TRASH":c.status,preview:view==="ACTIVE"?"Em aberto":view==="TRASH"?"Histórico excluído":"Conversa finalizada"}))},{headers:{"Cache-Control":"private, no-store"}});
}
