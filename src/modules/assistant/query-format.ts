import type {queryHub} from "./hub-queries";
const LABELS:Record<string,string>={title:"Atividade",status:"Situação",dueAt:"Prazo",dueDate:"Vencimento",blockedReason:"Impedimento",subject:"Assunto",routingArea:"Área",receivedAt:"Recebido",resolvedAt:"Resolvido",lastMessageAt:"Última mensagem",client:"Cliente",responsible:"Responsável",assignedTo:"Responsável",name:"Nome",role:"Perfil",companyName:"Empresa",expectedEndDate:"Previsão de conclusão",risk:"Prazo",categoryName:"Etapa",referenceLabel:"Referência",healthScore:"Indicador",createdAt:"Registro",originalName:"Arquivo",module:"Módulo",startsAt:"Início",endsAt:"Fim",priority:"Prioridade",body:"Aviso",documents:"Documentos registrados",reason:"Motivo",recordedSeconds:"Segundos apontados",expectedTotal:"Total esperado",parsedTotal:"Total lido",difference:"Diferença",service:"Serviço",email:"Conta",active:"Ativa",lastSyncAt:"Última sincronização",updatedAt:"Atualização"};
function safeValue(value:unknown,depth=0):string{
 if(value===null||value===undefined)return "não informado";
 if(value instanceof Date)return value.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});
 if(typeof value!=="object")return String(value).slice(0,700);
 if(depth>3)return "[detalhe limitado]";
 if(Array.isArray(value))return value.slice(0,8).map(v=>safeValue(v,depth+1)).join("; ");
 return Object.entries(value as Record<string,unknown>).filter(([key])=>key!=="id").map(([key,v])=>(LABELS[key]||key)+": "+safeValue(v,depth+1)).join(" · ");
}
export function formatHubResult(data:Awaited<ReturnType<typeof queryHub>>){
 return [data.title||data.area,typeof data.total==="number"?"Registros encontrados: "+data.total:undefined,
 data.summary?"Resumo: "+safeValue(data.summary):undefined,
 data.items.length?data.items.slice(0,12).map(row=>"• "+safeValue(row)).join("\n\n"):"Nenhum registro no recorte consultado.",
 (data.limited||data.items.length>12)?"Lista parcial; refine a pergunta ou abra a área para ver os demais.":undefined,
 data.notice,"Fonte: Hub · consulta em "+new Date(data.queriedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})].filter(Boolean).join("\n\n");
}
