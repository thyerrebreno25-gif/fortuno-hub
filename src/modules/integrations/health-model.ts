export type HealthStatus = "HEALTHY" | "ERROR" | "WARNING" | "PAUSED" | "NOT_CONFIGURED" | "CONFIGURED" | "UNKNOWN";
export type IntegrationHealth = {
 id:string; name:string; provider:string; processes:string; account?:string; critical:boolean;
 status:HealthStatus; detail:string; action:string; href:string; confirmedAt:string|null;
};
export const healthLabels:Record<HealthStatus,string>={HEALTHY:"Funcionando",ERROR:"Falha",WARNING:"Atenção",PAUSED:"Pausada",NOT_CONFIGURED:"Não configurada",CONFIGURED:"Configurada · sem teste de entrega",UNKNOWN:"Sem confirmação"};
export const healthColors:Record<HealthStatus,string>={HEALTHY:"teal",ERROR:"red",WARNING:"orange",PAUSED:"gray",NOT_CONFIGURED:"gray",CONFIGURED:"blue",UNKNOWN:"gray"};
export const iso=(value:Date|null|undefined)=>value?.toISOString()||null;
export const isStale=(value:Date|null|undefined,now:Date,minutes:number)=>!value||+now-+value>minutes*60000;
export function gmailHealth(input:{active:boolean;lastSyncAt:Date|null;createdAt:Date;watchExpiresAt:Date|null;receivingStartsAt?:Date|null;lastError?:string|null},now:Date):Pick<IntegrationHealth,"status"|"detail">{
 if(!input.active)return {status:"PAUSED",detail:"Caixa desconectada no Hub. O recebimento está pausado."};
 if(input.receivingStartsAt&&input.receivingStartsAt>now)return {status:"PAUSED",detail:"Recebimento programado para "+input.receivingStartsAt.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+" (Brasília). Somente mensagens novas a partir desse horário."};
 if(input.lastError)return {status:"ERROR",detail:/autoriz|reconect|401|403/i.test(input.lastError)?"A autorização do Gmail foi recusada. Reconecte a caixa.":"A última consulta ao Gmail falhou. O recebimento precisa de atenção."};
 if(input.receivingStartsAt&&(!input.lastSyncAt||input.lastSyncAt<input.receivingStartsAt)&&+now-+input.receivingStartsAt<7*60000)return {status:"WARNING",detail:"Horário de início alcançado; aguardando a primeira consulta automática de novos e-mails."};
 if(isStale(input.lastSyncAt||input.createdAt,now,7))return {status:"ERROR",detail:"Nenhuma sincronização bem-sucedida nos últimos 7 minutos. Novos e-mails podem estar parados."};
 if(!input.lastSyncAt)return {status:"WARNING",detail:"Conexão criada; aguardando a primeira sincronização."};
 if(!input.watchExpiresAt||input.watchExpiresAt<=now)return {status:"WARNING",detail:"Consulta periódica funcionando; a notificação imediata do Google está inativa."};
 return {status:"HEALTHY",detail:"Sincronização recente e notificações imediatas do Google ativas."};
}
export type DeliveryHealthInput={kind:"GENERAL"|"SERVICE";enabled:boolean;updatedAt:Date;spaceName:string|null;connectionStatus?:string|null;probeError?:string|null;delivery?:{day:string;status:string;sentAt:Date|null;lastError:string|null}};
export function reportHealth(input:DeliveryHealthInput,now:Date):Pick<IntegrationHealth,"status"|"detail"|"confirmedAt">{
 const confirmedAt=iso(input.delivery?.sentAt),hour=input.kind==="GENERAL"?"08":"13";
 if(!input.enabled)return {status:"PAUSED",detail:"Envio automático desativado na configuração.",confirmedAt};
 if(!input.spaceName||input.connectionStatus!=="CONNECTED")return {status:"ERROR",detail:"A conexão do Google Chat ou o destino do relatório precisa ser reconectado.",confirmedAt};
 if(input.probeError)return {status:"ERROR",detail:"Não foi possível confirmar o acesso ao espaço de destino no Google Chat.",confirmedAt};
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 let dueDay=today,cutoff=new Date(dueDay+"T"+hour+":00:00-03:00");
 for(let offset=0;offset<8;offset++){
  const weekday=new Date(dueDay+"T12:00:00Z").getUTCDay();
  if(weekday!==0&&weekday!==6&&+now>=+cutoff+10*60000)break;
  dueDay=new Date(+new Date(dueDay+"T12:00:00Z")-86400000).toISOString().slice(0,10);
  cutoff=new Date(dueDay+"T"+hour+":00:00-03:00");
 }
 const expected=input.kind==="GENERAL"?new Date(+new Date(dueDay+"T12:00:00Z")-86400000).toISOString().slice(0,10):dueDay;
 if(input.delivery?.status==="FAILED")return {status:"ERROR",detail:"A tentativa de envio das "+hour+"h falhou. O Hub mantém as tentativas automáticas previstas.",confirmedAt};
 if(input.updatedAt<=cutoff&&(!input.delivery||input.delivery.day<expected||input.delivery.day===expected&&input.delivery.status!=="SENT"))return {status:"ERROR",detail:"O último relatório previsto para as "+hour+"h ainda não teve o envio confirmado (tolerância de 10 minutos).",confirmedAt};
 return {status:"HEALTHY",detail:input.delivery?.day===expected&&input.delivery.status==="SENT"?"Envio das "+hour+"h confirmado pelo Google Chat.":"Conexão autorizada. Próximo envio às "+hour+"h em dia de semana.",confirmedAt};
}
