import type {queryHub} from "./hub-queries";
import {internalText} from "./internal-plan";
const STATUS:Record<string,string>={OPEN:"Aberta",IN_PROGRESS:"Em andamento",PAUSED:"Pausada",BLOCKED:"Impedida",COMPLETED:"Concluída",DISREGARDED:"Desconsiderada",NEW:"Novo",RESOLVED:"Resolvido",WAITING_CUSTOMER:"Aguardando cliente",WAITING_INTERNAL:"Aguardando equipe",SPAM:"Spam",SCHEDULED:"Agendada",CANCELLED:"Cancelada",DONE:"Concluída",ACTIVE:"Ativo",CLOSED:"Encerrado",PENDING:"Pendente",LOW:"Baixa",MEDIUM:"Média",HIGH:"Alta",CRITICAL:"Crítica"};
const LABELS:Record<string,string>={title:"Atividade",document:"CNPJ",notionSquad:"Equipe",payableResponsible:"A pagar",receivableResponsible:"A receber",operationLeader:"Supervisor",generalResponsible:"Gestor",number:"Número",supplierName:"Fornecedor",totalInvoice:"Valor da nota",fileName:"Arquivo",kind:"Tipo",currency:"Moeda",buyRate:"Compra",sellRate:"Venda",source:"Fonte",rateDate:"Data da cotação",issueDate:"Emissão",agenda:"Pauta",notes:"Notas",content:"Resumo da reunião",status:"Situação",dueAt:"Prazo",dueDate:"Vencimento",blockedReason:"Impedimento",subject:"Assunto",routingArea:"Área",receivedAt:"Recebido",resolvedAt:"Resolvido",lastMessageAt:"Última mensagem",client:"Cliente",responsible:"Responsável",assignedTo:"Responsável",name:"Nome",role:"Perfil",companyName:"Empresa",expectedEndDate:"Previsão",risk:"Prazo",categoryName:"Etapa",referenceLabel:"Referência",healthScore:"Indicador",createdAt:"Registro",originalName:"Arquivo",module:"Módulo",startsAt:"Início",endsAt:"Fim",priority:"Prioridade",body:"Aviso",documents:"Documentos",reason:"Motivo",recordedSeconds:"Segundos apontados",service:"Serviço",email:"Conta",active:"Ativa",lastSyncAt:"Última sincronização",updatedAt:"Atualização",count:"Quantidade",amount:"Valor",open:"Abertas",completed:"Concluídas",overdue:"Atrasadas"};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
function value(v:unknown):string{
 if(v==null)return "";
 if(v instanceof Date)return v.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"});
 if(typeof v==="string")return STATUS[v]||v.slice(0,350);
 if(typeof v==="number")return String(v);
 if(typeof v==="boolean")return v?"Sim":"Não";
 const json=(v as {toJSON?:()=>unknown}).toJSON;if(typeof json==="function"){const encoded=json.call(v);if(typeof encoded==="string"||typeof encoded==="number")return String(encoded);}
 const r=record(v);return typeof r.name==="string"?r.name:Object.entries(r).filter(([k])=>k!=="id"&&LABELS[k]).slice(0,3).map(([k,v])=>LABELS[k]+": "+value(v)).join(" · ");
}
const shortDate=(v:unknown)=>v?new Date(String(v)).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Sem prazo";
export function formatHubResult(data:Awaited<ReturnType<typeof queryHub>>,query=""){
 const countOnly=/\b(?:quantas?|quantidade|total)\b/.test(internalText(query))&&!/\b(?:quais|liste|mostre|detalhe)\b/.test(internalText(query));
 const title="**"+(data.title||data.area)+"**";
 const period=data.period?"Período: "+data.period.start?.split("-").reverse().join("/")+(data.period.end!==data.period.start?" a "+data.period.end?.split("-").reverse().join("/"):""):"";
 if(data.area==="tasks"||data.area==="daily"){
  const groups=Array.isArray(data.summary)?data.summary.map(record):[];
  const summary=groups.map(g=>{const n=typeof g._count==="number"?g._count:Number(record(g._count)._all||0);return n+" "+(STATUS[String(g.status)]||String(g.status)).toLocaleLowerCase("pt-BR");}).join(" · ");
  const notice=data.area==="daily"||/\b(?:tempo|carga|capacidade)\b/.test(internalText(query))?data.notice:"";
  const responsible=data.filters?.responsible_name;
  const top=title+(period?"\n"+period:"")+"\n\n"+(typeof data.total==="number"?"Encontrei **"+data.total+" "+(data.total===1?"atividade":"atividades")+"**"+(responsible?" de **"+responsible+"**":"")+" neste recorte.":"Atividades no recorte consultado.")+(summary?"\n"+summary:"");
  if(countOnly)return top+(notice?"\n\n"+notice:"");
  const rows=data.items.slice(0,8).map(raw=>{const r=record(raw);return "• **"+value(r.title||r.name)+"** — "+value(r.status||(data.area==="daily"?(r.completedAt?"COMPLETED":"OPEN"):""))+"\n"+[value(r.client),value(r.responsible||r.assignedTo),"Prazo: "+shortDate(r.dueAt||r.dueDate),r.blockedReason?"Impedimento: "+value(r.blockedReason):""].filter(Boolean).join(" · ");});
  return [top,notice,rows.length?rows.join("\n\n"):"Nenhuma atividade neste recorte.",data.total!==undefined&&data.total>rows.length?"Mostrando "+rows.length+" de "+data.total+". Abra a tela para ver todas ou refine por cliente ou colaborador.":""].filter(Boolean).join("\n\n");
 }
 const rows=data.items.slice(0,6).map(raw=>{const r=record(raw);const heading=value(r.title||r.subject||r.companyName||r.name||r.service||r.originalName);const details=Object.entries(r).filter(([k,v])=>!["id","title","subject","companyName","name","service","originalName"].includes(k)&&LABELS[k]&&v!=null&&value(v)).slice(0,5).map(([k,v])=>LABELS[k]+": "+value(v)).join(" · ");return "• "+(heading?"**"+heading+"**\n":"")+details;});
 return [title,period,typeof data.total==="number"?"**"+data.total+" registro(s)** encontrados.":"",!countOnly?rows.join("\n\n"):"",!countOnly&&(data.limited||data.items.length>6)?"Lista resumida. Abra a tela de origem ou refine a pergunta para mais detalhes.":"",data.notice].filter(Boolean).join("\n\n");
}
