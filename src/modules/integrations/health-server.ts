import {gmailReceivingStart} from "@/modules/atendimento/gmail/receiving-policy";
import "server-only";
import {Prisma} from "@/generated/prisma/client";
import {prisma} from "@/lib/prisma";
import {gmailHealth,reportHealth,isStale,iso,type IntegrationHealth} from "./health-model";
type ReportConfig={revision:string;enabled:boolean;updatedAt:Date;spaceName:string|null;configuredById:string;destinationName:string;status:string|null};
type Delivery={day:string;status:string;sentAt:Date|null;lastError:string|null};
export const monitorId=(org:string)=>"integration-monitor:"+org;
export const workerHeartbeatId="integration-worker-heartbeat";
const row=(id:string,name:string,provider:string,processes:string,href:string,critical=false):IntegrationHealth=>({id,name,provider,processes,href,critical,status:"NOT_CONFIGURED",detail:"Nenhuma conexão cadastrada.",action:"Abrir configuração",confirmedAt:null});
export async function collectIntegrationHealth(organizationId:string,now=new Date()){
 const items:IntegrationHealth[]=[];
 // Only public status fields are selected. Tokens never leave server probes.
 const sources=[
  {base:row("gmail","Recebimento de e-mails","Gmail","Central de e-mails · entrada e respostas","/atendimento",true),load:async()=>{
   const connections=await prisma.emailConnection.findMany({where:{organizationId,provider:"GMAIL"},select:{id:true,email:true,active:true,createdAt:true,lastSyncAt:true,watchExpiresAt:true,metadata:true},orderBy:{createdAt:"asc"}});
   const states=connections.length?await prisma.managementSyncState.findMany({where:{id:{in:connections.map(c=>"gmail-"+c.id)}},select:{id:true,lastError:true}}):[];
   return connections.map(c=>({...row("gmail:"+c.id,"Caixa de e-mail","Gmail","Central de e-mails · recebimento","/atendimento",true),account:c.email,confirmedAt:iso(c.lastSyncAt),...gmailHealth({...c,receivingStartsAt:gmailReceivingStart(c.metadata),lastError:states.find(s=>s.id==="gmail-"+c.id)?.lastError},now)}));
  }},
  {base:row("reports","Envios de relatórios","Google Chat","Relatórios automáticos · 08h e 13h","/gestao/relatorio-diario",true),load:async()=>{
   const [config]=await prisma.$queryRaw<ReportConfig[]>(Prisma.sql`SELECT c.revision,c.enabled,c."updatedAt",c."spaceName",c."configuredById",c."destinationName",g.status FROM "OperatorReportConfig" c LEFT JOIN "OperatorReportGoogleConnection" g ON g."organizationId"=c."organizationId" AND g."userId"=c."configuredById" WHERE c."organizationId"=${organizationId}`);
   if(!config)return [];
   const [general,service,probe]=await Promise.all([
    prisma.$queryRaw<Delivery[]>(Prisma.sql`SELECT day,status,"sentAt","lastError" FROM "OperatorReportDelivery" WHERE "organizationId"=${organizationId} AND "configRevision"=${config.revision} ORDER BY day DESC LIMIT 1`),
    prisma.$queryRaw<Delivery[]>(Prisma.sql`SELECT day,status,"sentAt","lastError" FROM "OperatorServiceReportDelivery" WHERE "organizationId"=${organizationId} AND "configRevision"=${config.revision} ORDER BY day DESC LIMIT 1`),
    prisma.managementSyncState.findUnique({where:{id:"integration-report-probe:"+organizationId},select:{lastError:true,lastFinishedAt:true}})
   ]);
   return (["GENERAL","SERVICE"] as const).map((kind,i)=>({...row("reports:"+kind,"Relatório das "+(i?"13h":"08h"),"Google Chat",i?"Atendimento e atividades do dia":"Resumo diário da operação","/gestao/relatorio-diario",true),account:config.destinationName,...reportHealth({...config,kind,connectionStatus:config.status,probeError:probe?.lastError,delivery:(i?service:general)[0]},now)}));
  }},
  {base:row("team-reports","Resumos dos times","Google Chat","Resumo das 13h por squad","/gestao/relatorio-diario",true),load:async()=>{
   const configs=await prisma.$queryRaw<Array<ReportConfig&{team:string;delivery:Delivery|null}>>(Prisma.sql`SELECT c.team,c.revision,c.enabled,c."updatedAt",c."spaceName",c."configuredById",c."destinationName",g.status,(SELECT row_to_json(d) FROM (SELECT day,status,"sentAt","lastError" FROM "OperatorTeamReportDelivery" WHERE "organizationId"=c."organizationId" AND team=c.team AND "configRevision"=c.revision ORDER BY day DESC LIMIT 1) d) AS delivery FROM "OperatorTeamReportConfig" c LEFT JOIN "OperatorReportGoogleConnection" g ON g."organizationId"=c."organizationId" AND g."userId"=c."configuredById" WHERE c."organizationId"=${organizationId}`);
   return Promise.all(configs.map(async c=>{const probe=await prisma.managementSyncState.findUnique({where:{id:"integration-team-report-probe:"+organizationId+":"+c.team},select:{lastError:true}});return {...row("team-reports:"+c.team,"Resumo das 13h · "+c.team,"Google Chat","Atividades e atendimento exclusivos do squad","/gestao/relatorio-diario",true),account:c.destinationName,...reportHealth({...c,kind:"SERVICE",connectionStatus:c.status,probeError:probe?.lastError,delivery:c.delivery||undefined},now)};}));
  }},

  {base:row("whatsapp-media","Preservação dos anexos","Supabase Storage","Arquivos recebidos no WhatsApp · retenção mínima de seis meses","/whatsapp",true),load:async()=>{
   const [stats]=await prisma.$queryRaw<Array<{saved:number;pending:number;failed:number;lagging:number;confirmedAt:Date|null}>>(Prisma.sql`SELECT
    COUNT(*) FILTER(WHERE status='SAVED')::int AS saved,
    COUNT(*) FILTER(WHERE status IN ('PENDING','PROCESSING','RETRY'))::int AS pending,
    COUNT(*) FILTER(WHERE status='UNAVAILABLE' OR status='RETRY' AND attempts>=3)::int AS failed,
    COUNT(*) FILTER(WHERE priority>=100 AND status IN ('PENDING','RETRY') AND "createdAt"<${new Date(+now-5*60000)})::int AS lagging,
    MAX("archivedAt") AS "confirmedAt" FROM "WhatsAppMediaArchive" WHERE "organizationId"=${organizationId}`);
   return [{...row("whatsapp-media","Preservação dos anexos","Supabase Storage","Arquivos recebidos no WhatsApp · retenção mínima de seis meses","/whatsapp",true),confirmedAt:iso(stats?.confirmedAt),status:stats?.failed||stats?.lagging?"ERROR":stats?.pending?"WARNING":stats?.saved?"HEALTHY":"CONFIGURED",detail:`${stats?.saved||0} arquivos preservados · ${stats?.pending||0} aguardando cópia · ${stats?.failed||0} com falha de preservação.${stats?.lagging?" Há arquivos novos aguardando cópia há mais de cinco minutos.":""}`} satisfies IntegrationHealth];
  }},
  {base:row("whatsapp","Mensagens do WhatsApp","Uazapi","Central WhatsApp · entrada, saída e transmissões","/whatsapp",true),load:async()=>{
   const c=await prisma.whatsAppConnection.findUnique({where:{organizationId},select:{id:true,status:true,phone:true,lastCheckedAt:true,lastError:true,expiresAt:true,webhookConfiguredAt:true}});
   if(!c)return [];
   const failed=c.status!=="CONNECTED"||Boolean(c.lastError)||Boolean(c.expiresAt&&c.expiresAt<=now);
   return [{...row("whatsapp","Mensagens do WhatsApp","Uazapi","Central WhatsApp · entrada, saída e transmissões","/whatsapp",true),account:c.phone||undefined,confirmedAt:iso(c.lastCheckedAt),status:failed?"ERROR":!c.webhookConfiguredAt||isStale(c.lastCheckedAt,now,15)?"WARNING":"HEALTHY",detail:failed?"A instância está desconectada, indisponível ou expirada.":!c.webhookConfiguredAt?"Instância conectada; webhook de recebimento sem confirmação.":isStale(c.lastCheckedAt,now,15)?"Última verificação da instância está desatualizada.":"Instância conectada e webhook configurado."} satisfies IntegrationHealth];
  }},
  {base:row("conta-azul","Contas dos clientes","Conta Azul","Consultas, conciliações, importações e envios financeiros","/integracoes/conta-azul"),load:async()=>{
   const rows=await prisma.contaAzulConnection.findMany({where:{organizationId},select:{id:true,active:true,status:true,lastSyncAt:true,lastError:true,client:{select:{name:true}}},orderBy:{client:{name:"asc"}}});
   return rows.map(c=>({...row("conta-azul:"+c.id,"Conta Azul do cliente","Conta Azul","Consultas, conciliações e importações financeiras","/integracoes/conta-azul"),account:c.client.name,confirmedAt:iso(c.lastSyncAt),status:!c.active?"PAUSED":c.status!=="CONNECTED"||c.lastError?"ERROR":"CONFIGURED",detail:!c.active?"Conexão desativada.":c.status!=="CONNECTED"||c.lastError?"A conexão ou a última consulta financeira apresentou falha.":"Autorização cadastrada. Estado confirmado pelas consultas financeiras; tokens de acesso são renováveis."} satisfies IntegrationHealth));
  }},
  {base:row("calendar","Agenda dos colaboradores","Google Agenda","Agenda, reuniões e recorrências","/agenda"),load:async()=>{
   const rows=await prisma.googleCalendarConnection.findMany({where:{organizationId},select:{id:true,userId:true,status:true,lastError:true,user:{select:{name:true}}}});
   const errors=await prisma.teamCalendarEvent.groupBy({by:["userId"],where:{organizationId,googleSyncStatus:"ERROR",status:{not:"CANCELLED"}},_count:{_all:true}});
   return rows.map(c=>{const error=errors.find(e=>e.userId===c.userId);return {...row("calendar:"+c.id,"Agenda do colaborador","Google Agenda","Agenda e sincronização de reuniões","/agenda"),account:c.user.name||undefined,confirmedAt:null,status:c.status!=="CONNECTED"||c.lastError||error?"ERROR":"CONFIGURED",detail:c.status!=="CONNECTED"||c.lastError?"A autorização da agenda precisa de atenção.":error?error._count._all+" compromisso(s) com falha de sincronização.":"Autorização cadastrada; sincronização confirmada ao enviar compromissos."} satisfies IntegrationHealth;});
  }},
  {base:row("notion","Cadastro e responsáveis","Notion","Clientes, responsáveis e regime tributário","/integracoes/notion"),load:async()=>{
   const c=await prisma.notionConnection.findUnique({where:{organizationId},select:{workspaceName:true,checkedAt:true,clientSyncEnabled:true,clientSyncAt:true,clientSyncReport:true}});
   if(!c)return [];
   const failed=Boolean(c.clientSyncReport&&typeof c.clientSyncReport==="object"&&"error" in c.clientSyncReport);
   return [{...row("notion","Cadastro e responsáveis","Notion","Clientes, responsáveis e regime tributário","/integracoes/notion"),account:c.workspaceName,confirmedAt:iso(c.clientSyncAt||c.checkedAt),status:failed?"ERROR":c.clientSyncEnabled&&isStale(c.clientSyncAt||c.checkedAt,now,35)?"ERROR":c.clientSyncEnabled&&c.clientSyncAt?"HEALTHY":"CONFIGURED",detail:failed?"A última sincronização dos clientes falhou.":c.clientSyncEnabled&&isStale(c.clientSyncAt||c.checkedAt,now,35)?"Sincronização automática sem confirmação há mais de 35 minutos.":c.clientSyncEnabled?"Sincronização de clientes habilitada.":"Workspace conectado; sincronização automática de clientes desativada."} satisfies IntegrationHealth];
  }},
  {base:row("fathom","Gravação e transcrição","Fathom","Central de reuniões · gravações e atas","/reunioes"),load:async()=>{
   const rows=await prisma.fathomConnection.findMany({where:{organizationId},select:{id:true,enabled:true,error:true,lastSyncAt:true,user:{select:{name:true}}}});
   return rows.map(c=>({...row("fathom:"+c.id,"Gravações de reuniões","Fathom","Importação de gravações e transcrições","/reunioes"),account:c.user.name||undefined,confirmedAt:iso(c.lastSyncAt),status:!c.enabled?"PAUSED":c.error?"ERROR":c.lastSyncAt?"HEALTHY":"CONFIGURED",detail:!c.enabled?"Importação desativada.":c.error?"A última importação do Fathom falhou.":"Importação habilitada; última sincronização indicada abaixo."} satisfies IntegrationHealth));
  }},
  {base:row("worker","Automações do Hub","Agendador","Recebimento de e-mails, transmissões e relatórios","/configuracoes?tab=connections",true),load:async()=>{
   const h=await prisma.managementSyncState.findUnique({where:{id:workerHeartbeatId},select:{lastStartedAt:true,lastFinishedAt:true,lastError:true}});
   return [{...row("worker","Automações do Hub","Agendador","Recebimento de e-mails, transmissões e relatórios","/configuracoes?tab=connections",true),confirmedAt:iso(h?.lastStartedAt),status:!h?.lastStartedAt?"UNKNOWN":isStale(h.lastStartedAt,now,7)||h.lastError?"ERROR":"HEALTHY",detail:!h?.lastStartedAt?"Aguardando o primeiro sinal do agendador após esta atualização.":isStale(h.lastStartedAt,now,7)?"O agendador não dá sinal há mais de 7 minutos. Verifique as automações.":h.lastError?"Um ou mais processos automáticos falharam no último ciclo.":"Agendador respondeu recentemente."} satisfies IntegrationHealth];
  }}
 ];
 const results=await Promise.allSettled(sources.map(s=>s.load()));
 results.forEach((result,i)=>{if(result.status==="fulfilled")items.push(...(result.value.length?result.value:[sources[i].base]));else items.push({...sources[i].base,status:"UNKNOWN",detail:"Não foi possível consultar os registros desta conexão. O estado anterior não será considerado recuperado."});});
 const configuration=[
  ["auth","Autenticação e acesso","Supabase","Login, dispositivos e usuários",Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),true],
  ["storage","Documentos e imagens","Supabase Storage","Anexos, imagens do WhatsApp e documentos",Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY),true],
  ["transactional-email","Envios de e-mail","Resend","Avisos de tarefas, convites, reuniões e recuperação de acesso",Boolean(process.env.RESEND_API_KEY),true],
  ["ai","Assistente e análise","OpenAI","Assistente IA, leitura de documentos e relatórios de reuniões",Boolean(process.env.OPENAI_API_KEY),false]
 ] as const;
 for(const [id,name,provider,processes,configured,critical]of configuration)items.push({...row(id,name,provider,processes,"/configuracoes?tab=connections",critical),status:configured?"CONFIGURED":"NOT_CONFIGURED",detail:configured?"Credenciais presentes. A configuração não equivale a um teste de entrega ou disponibilidade.":"Configuração ausente no ambiente do servidor.",action:"Revisar configuração do ambiente"});
 items.unshift({...row("database","Dados do Hub","PostgreSQL","Todas as telas e históricos","/configuracoes?tab=connections",true),status:results.some(r=>r.status==="fulfilled")?"HEALTHY":"UNKNOWN",detail:"Estado observado nas consultas desta verificação.",confirmedAt:results.some(r=>r.status==="fulfilled")?now.toISOString():null});
 return {checkedAt:now.toISOString(),items};
}
