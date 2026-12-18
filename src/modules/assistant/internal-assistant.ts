import {queryMemory} from "./query-context";
import {socialReply,notionFollowUp,hubFollowUp} from "./conversation";
import { planAssistantRequest } from "./request-plan";
import { formatHubResult } from "./query-format";
import type { queryHub } from "./hub-queries";
import { searchPlatformGuide } from "./platform-knowledge";
import { internalText, requestedInternalClient } from "./internal-plan";
import { executeAssistantTool, type AssistantToolContext } from "./tools";
import type { AssistantUploadedFile } from "./files";

export type InternalAssistantResult = {
  text: string;
  handled?: boolean;
  conversational?: boolean;
  toolEvents: Array<{ name: string; arguments: Record<string, unknown>; ok: boolean; queryContext?: ReturnType<typeof queryMemory> }>;
  consultedClientIds: string[];
  links: Array<{ label: string; href: string }>;
  reportTitle?: string;
};
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function array(value: unknown) { return Array.isArray(value) ? value.map(record) : []; }
function count(value: unknown) { return typeof value === "number" && Number.isFinite(value) ? String(value) : "não informado"; }
function money(value: unknown) { return typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value) : "não informado"; }
function name(value: unknown) { return typeof value === "string" ? value : "não informado"; }
const HELP = "Posso consultar dados de tarefas, clientes, e-mails, WhatsApp, impostos, equipe, reuniões, onboarding, auditoria, Notion e Conta Azul. Escreva o nome ou CNPJ do cliente na mensagem. Consultas reconhecidas não gastam créditos da OpenAI; outras perguntas podem usar os modos Mesclado ou Somente IA.";

export async function runInternalAssistant(input: {
  context: AssistantToolContext; prompt: string; client?: { id: string; name: string } | null;
  files: AssistantUploadedFile[]; ticketCodes: string[]; now?: Date; clientResolved?: boolean; history?: Array<{role:string;metadata?:unknown}>;
}): Promise<InternalAssistantResult> {
  const result: InternalAssistantResult = { text: "", handled: true, toolEvents: [], consultedClientIds: [], links: [] };
  const run = async (tool: string, args: Record<string, unknown>) => {
    try {
      const data = await executeAssistantTool(input.context, tool, JSON.stringify(args));
      result.toolEvents.push({ name: tool, arguments: args, ok: true, ...(tool==="query_hub"?{queryContext:queryMemory(data)}:{}) });
      if (typeof args.client_id === "string") result.consultedClientIds.push(args.client_id);
      if (tool === "search_clients") result.consultedClientIds.push(...array(data).flatMap((item) => typeof item.id === "string" ? [item.id] : []));
      return data;
    } catch (error) {
      result.toolEvents.push({ name: tool, arguments: args, ok: false });
      throw error;
    }
  };
  try {
    if (input.files.length || input.ticketCodes.length) {
      const messages = input.files.map((file) => {
        const analysis = file.analysis;
        if (analysis?.supported === true) return `${file.name}: ${name(analysis.acquirer)}; ${count(analysis.importedLines)} lançamento(s); total ${money(analysis.total)}; ${count(analysis.reviewLines)} para revisão.\n${Object.entries(record(analysis.byEvent)).map(([event, values]) => `${event}: ${count(record(values).count)} item(ns), ${money(record(values).amount)}`).join("\n")}`;
        if(file.readerIntent)return file.name+": identificado para "+file.readerIntent.label+". Use Abrir no leitor para levar o arquivo e o cliente identificado à tela de revisão, sem reenviar o arquivo à OpenAI.";
        return `${file.name}: ${file.parserError || "Use o leitor específico na página de Faturas, Adquirentes, Extratos ou Notas de compra. Este modo não usa IA para interpretar arquivos sem leitor configurado."}`;
      });
      if (input.ticketCodes.length) messages.push(`Chamado(s) criado(s) para o suporte: ${input.ticketCodes.join(", ")}.`);
      messages.push("Leitura interna, sem OpenAI. Nenhum lançamento financeiro foi enviado ou criado. Revise os valores e classificações na tela de importação antes de enviar.");
      result.handled = input.files.some(file=>Boolean(file.readerIntent||file.analysis||file.unsupportedAcquirerLayout));
      result.text = messages.join("\n\n"); result.links = [{ label: "Adquirentes", href: "/adquirentes" }, { label: "Faturas", href: "/faturas" }, { label: "Extratos", href: "/extratos" }];
      return result;
    }
    const follow=hubFollowUp(input.prompt,input.history||[],input.client?.id);
    const query=follow?.query||notionFollowUp(input.prompt,input.history||[],input.client?.id);
    if(input.client&&/\b(?:e qual cliente|qual (?:e )?a razao social|qual (?:e )?o cliente)\b/.test(internalText(input.prompt))){
      result.text="Encontrei **"+input.client.name+"** no cadastro do Hub. É esse o cliente que você está procurando?";result.consultedClientIds=[input.client.id];return result;
    }
    const plan:ReturnType<typeof planAssistantRequest> = follow?{kind:"HUB",area:follow.area,period:follow.period}:planAssistantRequest(query, input.now);
    if (plan.kind === "GREETING" || plan.kind === "UNKNOWN") { result.text = plan.kind==="GREETING"?socialReply(input.prompt,input.context.member.user?.name)||HELP:HELP; result.handled = plan.kind !== "UNKNOWN"; result.conversational=plan.kind==="GREETING"; return result; }
    if (plan.kind === "CLARIFY_PERIOD") {result.text="Informe um período válido e o ano: por exemplo, janeiro de 2027 ou de 01/01/2027 a 31/01/2027.";return result;}
    if (plan.kind === "LEARNING") {
      result.text = "O aprendizado está na página de Faturas. Importe a fatura, clique em Aprender categorias, escolha a conta/cartão e o período do histórico no Conta Azul, revise e confirme. As categorias pendentes da fatura aberta serão preenchidas, e as regras ficarão salvas para próximas faturas. Não precisa da OpenAI e não altera lançamentos no Conta Azul.";
      result.links = [{ label: "Abrir Faturas", href: "/faturas" }]; return result;
    }
    if (plan.kind === "WORKFLOW") {
      result.text = "Posso orientar e consultar dados, mas não executo envios financeiros pelo chat interno. Use a tela da importação para revisar e confirmar o envio ao Conta Azul. Nenhum lançamento foi criado, liquidado ou excluído.";
      result.links = [{ label: "Faturas", href: "/faturas" }, { label: "Adquirentes", href: "/adquirentes" }, { label: "Notas de compra", href: "/notas-fiscais" }]; return result;
    }
    if (plan.kind === "HELP") {
      const guides = searchPlatformGuide(plan.query || input.prompt).slice(0,2);
      result.handled = guides.length > 0;
      result.text = guides.length ? guides.map(item=>item.content).join("\n\n")+"\n\nResposta da base interna do Fortuno, sem IA externa." : HELP; return result;
    }
    if (plan.kind === "SEARCH") {
      const clients = array(await run("search_clients", { query: plan.query || "" }));
      result.text = clients.length ? `Clientes disponíveis para seu usuário (até 20):\n${clients.map((client) => `• ${name(client.name)}${client.document ? ` — ${name(client.document)}` : ""}`).join("\n")}\n\nEscreva o nome do cliente na próxima mensagem para consultar seus dados.` : "Nenhum cliente localizado dentro do seu acesso. Confira o nome ou documento.";
      return result;
    }
    let client = input.client;
    const target = input.clientResolved || (plan.kind==="HUB"&&plan.area==="email"&&/\bnao identificad/.test(internalText(input.prompt))) ? "" : requestedInternalClient(input.prompt);
    if (target && (!client || internalText(client.name) !== target)) {
      const found = array(await run("search_clients", { query: target }));
      if (found.length !== 1 || typeof found[0].id !== "string" || typeof found[0].name !== "string") {
        result.text = "Não identifiquei um único cliente dentro do seu acesso. Escreva o nome completo ou CNPJ do cliente e repita a solicitação."; return result;
      }
      client = { id: found[0].id, name: found[0].name };
    }
    if (plan.kind === "HUB") {
      const data = await run("query_hub", {area:plan.area,search_term:follow?.searchTerm||"",record_id:follow?.recordId||"",status:follow?.status||"",offset:follow?.offset||0,client_id:follow?.clientId??client?.id??"",query,period_start:plan.period?.start||"",period_end:plan.period?.end||""}) as Awaited<ReturnType<typeof queryHub>>;
      result.text = formatHubResult(data,query); if(data.href)result.links=[{label:"Abrir "+(data.title||"área"),href:data.href}];return result;
    }
    if (!client) { result.text = "Informe o nome ou CNPJ do cliente na mensagem para consultar informações ou gerar um relatório."; return result; }
    if(plan.kind === "POSITION") {
      const data=record(await run("get_client_financial_position",{client_id:client.id,metric:plan.metric,period_start:plan.period?.start||"",period_end:plan.period?.end||""}));
      result.text=client.name+" — "+({BALANCE:"Saldos atuais",OPEN_PAYABLES:"Contas a pagar em aberto",OPEN_RECEIVABLES:"Contas a receber em aberto",OVERDUE_RECEIVABLES:"Inadimplência — vencidos em aberto"}[plan.metric])+"\n\n"+(plan.metric==="BALANCE"?array(data.accountBalances).map(item=>"• "+name(item.name)+": "+money(item.balance)+(item.error?" — indisponível":"")).join("\n"):count(data.count)+" título(s) · "+money(data.amount))+"\n\n"+(data.partial?"Consulta parcial: não trate o valor como total completo.\n":"")+name(data.notice)+"\nFonte: Conta Azul · "+name(data.queriedAt);
      result.links=[{label:"Abrir Gestão",href:"/gestao"}];return result;
    }
    if (plan.kind === "NOTION") {
      const data = record(await run("get_client_notion_access", { client_id: client.id, query }));
      result.text = `${client.name} — informações encontradas no Notion\n\n${array(data.sections).map((section) => `${name(section.title)}\n${name(section.text)}`).join("\n\n") || "Não encontrei os dados pedidos no conteúdo que consegui consultar."}\n\n${(Array.isArray(data.notices) ? data.notices.filter((notice) => typeof notice === "string") : []).join("\n")}\n\nFonte: Notion, consultado em ${name(data.queriedAt)}. Conteúdo de referência; não foram executadas ações bancárias.`;
      result.links = array(data.sections).filter(section=>typeof section.url==="string").map(section=>({label:"Abrir "+name(section.title),href:String(section.url)})).slice(0,5);
      if(!result.links.length&&typeof data.sourceUrl==="string")result.links=[{label:"Abrir página do cliente no Notion",href:data.sourceUrl}];
    } else if (plan.kind === "OVERVIEW") {
      const data = record(await run("get_client_overview", { client_id: client.id }));
      const connection = record(data.contaAzulConnection);
      result.text = `${client.name}\nDocumento: ${name(data.document)}\nLíder: ${name(record(data.operationLeader).name)}\nContas a pagar: ${name(record(data.payableResponsible).name)}\nContas a receber: ${name(record(data.receivableResponsible).name)}\nResponsável geral: ${name(record(data.generalResponsible).name)}\nConta Azul: ${connection.active === true ? name(connection.status) : "sem conexão ativa"}\n\nFonte: cadastro interno do Fortuno. Sem IA externa.`;
      result.reportTitle = `Resumo operacional - ${client.name}`;
    } else if (plan.kind === "CATALOG") {
      const data = record(await run("get_client_conta_azul_catalog", { client_id: client.id, catalog: plan.catalog, query: "" }));
      result.text = `${client.name} — cadastros do Conta Azul\n${array(data.items).map((item) => `• ${name(item.name)}${item.type ? ` (${name(item.type)})` : ""}`).join("\n") || "Nenhum cadastro localizado."}\n\n${count(data.count)} item(ns) retornado(s).${data.truncated ? " A lista é limitada; refine a consulta no Conta Azul." : ""} Consulta direta, sem OpenAI.`;
    } else if (plan.kind === "REPORT") {
      if (!plan.period) { result.text = "Informe um período válido: ‘mês atual’, ‘mês passado’, ‘agosto de 2026’ ou ‘de 01/08/2026 a 31/08/2026’. O relatório consulta lançamentos por vencimento."; return result; }
      const data = record(await run("audit_client_financials", { client_id: client.id, period_start: plan.period.start, period_end: plan.period.end }));
      const pay = record(data.payables), receive = record(data.receivables), fortuno = record(data.fortuno);
      const source = record(data.source);
      if(source.partial)result.text="CONSULTA PARCIAL: o limite de dados ou tempo foi atingido; os valores não representam totais completos.\n\n";
      result.text += `RELATÓRIO FINANCEIRO PRELIMINAR\n${client.name}\nPeríodo: ${plan.period.start} a ${plan.period.end} (vencimento)\nConsultado em: ${name(source.queriedAt)}\n\nContas a pagar: ${count(pay.count)} lançamento(s), ${money(pay.amount)}\nVencidos em aberto: ${count(pay.overdueCount)}, ${money(pay.overdueAmount)}\nContas a receber: ${count(receive.count)} lançamento(s), ${money(receive.amount)}\nVencidos em aberto: ${count(receive.overdueCount)}, ${money(receive.overdueAmount)}\n\nSaldos atuais informados pelo Conta Azul (não são os saldos do fim do período):\n${array(data.accountBalances).map((item) => `• ${name(item.name)}: ${money(item.balance)}${item.error ? " — saldo indisponível" : ""}`).join("\n") || "Nenhum saldo disponível."}\n\nPendências internas: ${count(fortuno.openOperations)} atividade(s), ${count(fortuno.overdueOperations)} vencida(s), ${count(fortuno.openFindings)} achado(s) de auditoria em aberto.\n\nFontes: API do Conta Azul e pendências do Fortuno. Consulta por vencimento, limitada a 1.000 eventos por direção. Não compara com saldo bancário nem confirma conciliação completa, competência ou recorrências ausentes. Não substitui conferência documental. Gerado por regras internas, sem OpenAI; nenhum lançamento foi alterado.`;
      result.reportTitle = `Relatório financeiro - ${client.name} - ${plan.period.start}`;
    }
    return result;
  } catch (error) {
    result.text = `Não foi possível concluir a consulta interna: ${error instanceof Error ? error.message : "falha inesperada"}. Nenhuma chamada à OpenAI foi feita.`;
    return result;
  }
}
