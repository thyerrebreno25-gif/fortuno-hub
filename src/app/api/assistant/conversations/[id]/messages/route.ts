import {clearsClientContext,isQueryContinuation} from "@/modules/assistant/query-context";
import {privateSafeHistory} from "@/modules/assistant/private-reading";
import {assistantExecution,type AssistantMode} from "@/modules/assistant/execution";
import {assistantIsDeleted} from "@/modules/assistant/history";
import {aiProviderPolicy} from "@/modules/api-usage/server";
import {parseLocalAssistantFiles} from "@/modules/assistant/local-files";
import { resolveClientMention,resolveClientClarification,pendingClientClarification } from "@/modules/assistant/client-resolution";
import { reserveAssistantAI } from "@/modules/assistant/ai-budget";
import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { findAssistantClient, getAssistantMember, listAssistantClients } from "@/modules/assistant/auth";
import {
  inspectAssistantFile,
  uploadAssistantFileToOpenAI,
  type AssistantUploadedFile,
} from "@/modules/assistant/files";
import { OpenAIRequestError, runFortunoAssistant, formatFortunoAnswer } from "@/modules/assistant/openai";
import { createAssistantSupportTicket } from "@/modules/assistant/tools";
import { ASSISTANT_HISTORY_MESSAGES, historyClientIds, historyUsesNotion, historyRequiredModules, historyScopeClientIds, assistantAccessScope, historyScopeChanged } from "@/modules/assistant/context";
import { getRolePermissions } from "@/modules/permissions/permissions";
import type { OpenAIErrorDetails, OpenAIUsage } from "@/modules/assistant/openai-errors";
import { runInternalAssistant, type InternalAssistantResult } from "@/modules/assistant/internal-assistant";

export const maxDuration = 300;
const MAX_FILES = 5;
const MAX_FILE_SIZE = 15 * 1024 * 1024;

type Context = { params: Promise<{ id: string }> };

function titleFrom(prompt: string, files: Array<{name:string}>) {
  const source = prompt.trim() || (files[0] ? `Analisar ${files[0].name}` : "Nova conversa");
  return source.length > 58 ? `${source.slice(0, 58).trim()}…` : source;
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function POST(request: Request, context: Context) {
  const member = await getAssistantMember();
  if (!member) return NextResponse.json({ error: "Sessão inválida ou acesso não autorizado." }, { status: 401 });
  const { id } = await context.params;
  const conversation = await prisma.assistantConversation.findFirst({
    where: { id, organizationId: member.organizationId, userId: member.userId, status: "ACTIVE" },
    select: {
      id: true,
      title: true,
      clientId: true,
      client: { select: { id: true, name: true } },
      messages: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: ASSISTANT_HISTORY_MESSAGES,
        select: { id: true, role: true, content: true, attachments: true, metadata: true },
      },
    },
  });
  if (!conversation||await assistantIsDeleted(member.organizationId,member.userId,id)) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  const history = [...conversation.messages].reverse();
  if(historyScopeChanged(history,assistantAccessScope(member)))return NextResponse.json({error:"O acesso desta conversa foi alterado. Inicie uma nova conversa."},{status:403});
  const scopeIds=historyScopeClientIds(history);
  if(scopeIds.length){const available=new Set((await listAssistantClients(member)).map(c=>c.id));if(scopeIds.some(id=>!available.has(id)))return NextResponse.json({error:"Há clientes de uma consulta anterior fora da carteira atual. Inicie uma nova conversa."},{status:403});}
  const currentPermissions=await getRolePermissions(member.organizationId,member.role);
  if(historyRequiredModules(history).some(module=>!currentPermissions[module].canView))return NextResponse.json({error:"Seu acesso a uma área consultada nesta conversa foi alterado. Inicie uma nova conversa."},{status:403});
  if (historyUsesNotion(history) && !(await getRolePermissions(member.organizationId, member.role)).NOTION.canView) return NextResponse.json({ error: "Seu perfil não tem mais acesso ao conteúdo do Notion desta conversa." }, { status: 403 });
  // Revalidar também clientes consultados em mensagens anteriores antes de reutilizar contexto.
  const clientIds = new Set([...(conversation.clientId ? [conversation.clientId] : []), ...historyClientIds(history)]);
  for (const clientId of clientIds) {
    if (!await findAssistantClient(member, clientId)) {
      return NextResponse.json({ error: "Um cliente desta conversa não está mais disponível para seu usuário." }, { status: 403 });
    }
  }

  const form = await request.formData();
  const mode = String(form.get("mode") || "INTERNAL");
  if (!["INTERNAL", "AUTO", "AI"].includes(mode)) return NextResponse.json({ error: "Modo de atendimento inválido." }, { status: 400 });
  const formatMessageId = String(form.get("formatMessageId")||"");
  const formatSource = formatMessageId ? history.find(item=>item.id===formatMessageId&&item.role==="ASSISTANT") : null;
  if(formatMessageId&&!formatSource)return NextResponse.json({error:"A resposta para elaborar não está no contexto recente. Faça a consulta novamente."},{status:400});
  const prompt = String(form.get("message") || "").trim().slice(0, 12_000);
  const files = form.getAll("files").filter((item): item is File => item instanceof File && item.size > 0).slice(0, MAX_FILES);
  let localFiles:AssistantUploadedFile[]=[];
  try{localFiles=parseLocalAssistantFiles(JSON.parse(String(form.get("localFiles")||"[]")),prompt);}catch{return NextResponse.json({error:"Os arquivos encaminhados ao leitor são inválidos ou excedem o limite de 15 MB."},{status:400});}
  if(localFiles.length+files.length>MAX_FILES)return NextResponse.json({error:"Anexe até cinco arquivos por mensagem."},{status:400});
  if (!prompt && files.length === 0&&localFiles.length===0) return NextResponse.json({ error: "Escreva uma mensagem ou anexe um arquivo." }, { status: 400 });
  const oversized = files.find((file) => file.size > MAX_FILE_SIZE);
  if (oversized) return NextResponse.json({ error: `${oversized.name} excede o limite de 15 MB.` }, { status: 400 });

  const clients=await listAssistantClients(member);
  if(clients.length>2000)return NextResponse.json({error:"A carteira excede o limite da Assistente. Refine pelo cadastro."},{status:422});
  const pending=pendingClientClarification(history);
  const chosen=pending?resolveClientClarification(prompt,clients.filter(c=>pending.candidateIds.includes(c.id))):null;
  const clearClient=clearsClientContext(prompt);
  const resolution=chosen||resolveClientMention(prompt,clients,conversation.client,{operationalContext:isQueryContinuation(prompt,history)});
  const intentPrompt=chosen&&pending?pending.prompt:prompt;
  const resolvedClient=!clearClient&&resolution.kind==="resolved"?resolution.client:null;
  const clarification=clearClient?null:resolution.kind==="ambiguous"?"Encontrei mais de um cliente: "+resolution.candidates.map(c=>c.name).join("; ")+". Informe o nome completo ou CNPJ para escolher corretamente.":resolution.kind==="none"&&resolution.explicit?"Não localizei esse cliente dentro do seu acesso. Informe o nome completo ou CNPJ.":null;
  // Automático prioriza a base. Arquivos reconhecidos nunca são enviados à OpenAI.
  const aiPolicy=await aiProviderPolicy(member.organizationId);
  if(formatSource&&historyUsesNotion([formatSource]))return NextResponse.json({error:"Acessos do Notion ficam na resposta interna; esse conteúdo não é encaminhado à IA compartilhada."},{status:400});
  const apiKey = aiPolicy.enabled&&mode !== "INTERNAL" ? process.env.OPENAI_API_KEY?.trim() : undefined;
  const inspected: AssistantUploadedFile[] = [];
  const ticketCodes: string[] = [];
  for (const file of files) {
    const metadata = await inspectAssistantFile(file, prompt || file.name);
    if (metadata.unsupportedAcquirerLayout) {
      const ticket = await createAssistantSupportTicket({
        context: { member, conversationId: conversation.id },
        subject: `Novo layout de adquirente: ${file.name}`,
        description: `O Assistente Fortuno recebeu a planilha ${file.name}, mas nenhum leitor de adquirente reconheceu o layout. Solicitação do usuário: ${prompt || "analisar e configurar o arquivo"}.`,
        priority: "MEDIUM",
        module: "Adquirentes",
        clientId: resolvedClient?.id||null,
        attachments: [{ name: file.name, size: file.size, type: file.type, openAiFileId: metadata.openAiFileId || null }],
        technicalContext: { parserError: metadata.parserError, openAiFileId: metadata.openAiFileId || null },
      });
      ticketCodes.push(ticket.code);
      metadata.analysis = { ...(metadata.analysis || {}), supportTicket: ticket.code };
    }
    inspected.push(metadata);
  }

  inspected.push(...localFiles);
  const attachmentData = inspected.map(({ name, size, type, openAiFileId, analysis }) => ({
    name,
    size,
    type,
    ...(openAiFileId ? { openAiFileId } : {}),
    ...(analysis ? { analysis } : {}),
  }));
  const userMessage = await prisma.assistantMessage.create({
    data: {
      conversationId: conversation.id,
      role: "USER",
      content: prompt || `Analisar ${[...files,...localFiles].map((file) => file.name).join(", ")}`,
      attachments: asJson(attachmentData),
      metadata: asJson({ contextClientId: resolvedClient?.id||null }),
    },
    select: { id: true, role: true, content: true, attachments: true, metadata: true, createdAt: true },
  });

  let reply: string;
  let responseId: string | null = null;
  let toolEvents: Array<{ name: string; arguments: Record<string, unknown>; ok: boolean }> = [];
  let openAiUsage: OpenAIUsage | undefined;
  let openAiError: OpenAIErrorDetails | undefined;
  let consultedClientIds: string[] = [];
  let internalResult: InternalAssistantResult | undefined;
  try {
    if(clarification&&!formatSource){
      internalResult={text:clarification,handled:true,toolEvents:[],consultedClientIds:[],links:[]};
    }else if(!formatSource){
      internalResult=assistantExecution((apiKey?mode:"INTERNAL") as AssistantMode,intentPrompt,history,resolvedClient?.id,inspected.length>0)==="AI"?{text:"Você pode reformular a pergunta ou usar a base interna enquanto a IA estiver indisponível.",handled:false,toolEvents:[],consultedClientIds:[],links:[]}:await runInternalAssistant({context:{member,conversationId:conversation.id},prompt:intentPrompt,client:resolvedClient,clientResolved:true,files:inspected,ticketCodes,history});
    }
    if(formatSource&&apiKey){
      await reserveAssistantAI(member,userMessage.id,resolvedClient?.id||null);
      const result=await formatFortunoAnswer(formatSource.content,{member,conversationId:conversation.id});
      reply=result.text;responseId=result.responseId;openAiUsage=result.usage;
      const metadata=formatSource.metadata as Record<string,unknown>|null;
      consultedClientIds=Array.isArray(metadata?.consultedClientIds)?metadata.consultedClientIds.filter((id):id is string=>typeof id==="string"):[];
      toolEvents=Array.isArray(metadata?.toolEvents)?metadata.toolEvents as typeof toolEvents:[];
    }else if(internalResult?.handled!==false||!apiKey){
      reply=formatSource?"A IA não está configurada. A resposta consultada continua disponível acima.":internalResult!.text;
      toolEvents=internalResult?.toolEvents||[];consultedClientIds=internalResult?.consultedClientIds||[];
    }else{
      if(aiPolicy.complimentaryEnabled&&files.length)throw new Error("Use o leitor interno para documentos nesta configuração de compartilhamento; os anexos não foram enviados à OpenAI.");
      await reserveAssistantAI(member,userMessage.id,resolvedClient?.id||null);
      for(let index=0;index<files.length;index++){
        if(!inspected[index].readerIntent&&inspected[index].analysis?.supported!==true)inspected[index].openAiFileId=await uploadAssistantFileToOpenAI(files[index],apiKey,{organizationId:member.organizationId,userId:member.userId,feature:"ASSISTANT_FILES"});
      }
      const result=await runFortunoAssistant({context:{member,conversationId:conversation.id},prompt:intentPrompt,client:resolvedClient,files:inspected,history:privateSafeHistory(history)});
      reply=result.text;responseId=result.responseId;toolEvents=result.toolEvents;openAiUsage=result.usage;consultedClientIds=result.consultedClientIds;internalResult=result.links?.length?{text:"",handled:true,links:result.links,toolEvents:[],consultedClientIds:[]}:undefined;
    }
  } catch (error) {
    reply = error instanceof OpenAIRequestError ? error.message : `Não consegui concluir a resposta inteligente agora: ${error instanceof Error ? error.message : "falha inesperada"}.`;
    if (error instanceof OpenAIRequestError) {
      openAiError = error.details;
      openAiUsage = error.usage;
      console.warn("assistant_openai_error", { ...error.details, ...(error.usage ? { usage: error.usage } : {}) });
    }
    if(aiPolicy.fallbackToInternal&&internalResult?.handled===false)reply += "\n\n"+internalResult.text;
    if (ticketCodes.length) reply += ` O chamado ${ticketCodes.join(", ")} foi criado normalmente.`;
  }

  const assistantMessage = await prisma.$transaction(async (transaction) => {
    const message = await transaction.assistantMessage.create({
      data: {
        conversationId: conversation.id,
        role: "ASSISTANT",
        content: reply,
        metadata: asJson({ responseId, ticketCodes, toolEvents, accessScope:assistantAccessScope(member),
          ...(toolEvents.some(event=>event.name==="query_hub"&&!event.arguments.client_id)?{scopeClientIds:clients.map(c=>c.id)}:{}), contextClientId: resolvedClient?.id||null,
          consultedClientIds, executionMode: responseId ? "AI" : "INTERNAL",
          ...(internalResult?.conversational?{conversational:true}:{}),
          ...(resolution.kind==="ambiguous"?{clientClarification:{prompt:intentPrompt,candidateIds:resolution.candidates.map(c=>c.id)}}:{}),
          ...(internalResult ? { internalLinks: internalResult.links, ...(internalResult.reportTitle ? { reportTitle: internalResult.reportTitle } : {}) } : {}),
          fileRoutes:toolEvents.filter(event=>event.name==="prepare_file_reader"&&event.ok).map(event=>event.arguments),
          ...(openAiUsage ? { openAiUsage, centralUsageTracked:true } : {}), ...(openAiError ? { openAiError } : {}) }),
      },
      select: { id: true, role: true, content: true, attachments: true, metadata: true, createdAt: true },
    });
    await transaction.assistantConversation.update({
      where: { id: conversation.id },
      data: {
        ...(conversation.title === "Nova conversa" ? { title: titleFrom(prompt, [...files,...localFiles]) } : {}),
        lastOpenAiResponseId: responseId,
        ...(resolvedClient?{clientId:resolvedClient.id}:clearClient?{clientId:null}:{}),
      },
    });
    return message;
  });

  return NextResponse.json({ userMessage, assistantMessage, ticketCodes, resolvedClient, clientContextId:clearClient?null:resolvedClient?.id||conversation.clientId });
}
