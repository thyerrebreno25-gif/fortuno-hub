import { legacyStandardStages } from "./legacy-stages";
import type { Project, Stage, Task, TransitionAssignments, TransitionKind, TransitionMember, TransitionRole } from "./project-types";

export const TRANSITION_VERSION = 2;
export const transitionRoleLabels: Record<TransitionRole, string> = {
  commercial: "Comercial", financial: "Financeiro interno", supervisor: "Supervisor da squad", operator: "Operação", manager: "Gerencial",
};
export class TransitionError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export const taskDone = (task: Pick<Task, "status">) => ["COMPLETED", "NOT_APPLICABLE"].includes(task.status);
export const isTransition = (project: Pick<Project, "workflowVersion">) => project.workflowVersion === TRANSITION_VERSION;
export const EXIT_RECURRENCES_TASK = "exit-item-6";
export function augustoMember(members:TransitionMember[]) {
  const matches=members.filter(member=>/^(augusto|agusto)(?:\s|$)/i.test(member.name?.trim()||""));
  return matches.length===1?matches[0]:null;
}

const initial: Array<{id:string;name:string;role:TransitionRole;weight:number;items:string[]}> = [
  {id:"commercial",name:"Receber repasse comercial",role:"commercial",weight:10,items:[
    "Confirmar assinatura e escopo contratado.",
    "Revisar dados do cliente no CRM e condições comerciais.",
    "Registrar contatos, expectativas, exceções e promessas feitas.",
    "Entregar contrato e histórico ao responsável pela implantação.",
    "Definir responsável e data de início do onboarding.",
  ]},
  {id:"internal-finance",name:"Realizar cadastro financeiro interno do cliente",role:"financial",weight:10,items:[
    "Cadastrar o cliente no financeiro interno com dados contratuais.",
    "Configurar cobrança e vencimentos do serviço.",
    "Emitir cobrança inicial conforme contrato.",
    "Conferir envio e situação do primeiro pagamento.",
    "Registrar cadastro e encaminhar pendências à implantação.",
  ]},
  {id:"conta-azul",name:"Cadastrar e configurar Conta Azul",role:"financial",weight:10,items:[
    "Verificar se o cliente já possui conta e histórico no Conta Azul.",
    "Criar ou vincular o ambiente correto ao painel autorizado.",
    "Conferir empresa, titular e dados cadastrais.",
    "Cadastrar usuários e permissões necessários.",
    "Testar acesso da equipe e do cliente.",
    "Registrar ambiente e evidência sem expor senhas na tarefa.",
  ]},
  {id:"welcome",name:"Enviar boas-vindas e realizar reunião inicial",role:"supervisor",weight:5,items:[
    "Conferir contatos, logo e informações básicas do cliente.",
    "Criar ou confirmar canal de atendimento e participantes autorizados.",
    "Enviar boas-vindas, guia e orientação de uso dos canais.",
    "Agendar a reunião inicial com os participantes necessários.",
    "Levantar histórico do BPO anterior, quando houver migração.",
    "Na reunião: confirmar escopo, objetivos e expectativas.",
    "Na reunião: mapear processos atuais de recebimentos e pagamentos.",
    "Na reunião: mapear contas, sistemas, documentos e responsáveis.",
    "Acordar janelas de envio, aprovação e atendimento.",
    "Listar pendências e próximos passos com responsáveis.",
    "Registrar ata e atualizar o cronograma.",
  ]},
  {id:"documents",name:"Levantar documentos, acessos e processos",role:"supervisor",weight:5,items:[
    "Documentar os processos e decisões levantados.",
    "Listar bancos, meios de recebimento, prefeitura e sistemas necessários.",
    "Solicitar documentos, extratos e acessos pendentes aos responsáveis autorizados.",
    "Confirmar certificado digital e origens de envio automático de documentos, quando aplicáveis.",
    "Conferir permissões de consulta, operação e aprovação conforme escopo.",
    "Testar cada acesso no ambiente correto e conferir integrações e extratos.",
    "Registrar acesso validado ou pendência, com responsável e prazo.",
    "Disponibilizar o material à equipe operacional.",
  ]},
];
const exit: Array<{title:string;role:TransitionRole}> = [
  {title:"Confirmar formalização do encerramento, escopo e data de corte com a gestão.",role:"manager"},
  {title:"Conferir cobranças, saldos e pendências contratuais.",role:"financial"},
  {title:"Concluir ou relacionar pendências até a data de corte.",role:"operator"},
  {title:"Organizar documentos, saldos e histórico para devolução ao cliente ou ao novo responsável.",role:"supervisor"},
  {title:"Conferir a entrega e registrar o recebimento.",role:"supervisor"},
  {title:"Desativar recorrências futuras na data autorizada.",role:"financial"},
  {title:"Revogar ou transferir acessos e vínculos do Conta Azul conforme titularidade e autorização.",role:"financial"},
  {title:"Atualizar cadastro, registrar motivo da saída e concluir comunicação de encerramento.",role:"manager"},
];
function makeTask(id: string, title: string, role: TransitionRole): Task {
  return { id, title, role, tip: "Registre as evidências e pendências desta etapa. Acessos e senhas permanecem no cofre autorizado.", status:"NOT_STARTED",estimatedMinutes:30,trackedSeconds:0,runningSince:null,comments:[] };
}
export function transitionStages(kind: TransitionKind): Stage[] {
  // Keep persistent item IDs independent of their displayed order.
  if (kind === "OFFBOARDING") return [0,5,1,2,3,4,6,7].map(index=>{const item=exit[index];return {id:`exit-${index+1}`,name:item.title,department:transitionRoleLabels[item.role],weight:index===7?16:12,completedAt:null,tasks:[makeTask(`exit-item-${index+1}`,item.title,item.role)]};});
  const stages: Stage[] = initial.map(stage=>({id:stage.id,name:stage.name,department:transitionRoleLabels[stage.role],weight:stage.weight,completedAt:null,tasks:stage.items.map((title,index)=>makeTask(`${stage.id}-${index+1}`,title,stage.role))}));
  const remaining = legacyStandardStages().slice(4);
  const weights = [8,8,12,12,8,7,5];
  remaining.forEach((stage,index)=>{ stage.weight=weights[index];stage.completedAt=null;stage.tasks.forEach(task=>{task.role=["ar","ap","payment-window"].includes(stage.id)?"operator":stage.id==="closure"?"manager":"supervisor";}); });
  const release=remaining.flatMap(stage=>stage.tasks).find(task=>task.id==="close-client");
  if(release){release.title="Conferir cadastro e liberar operação";release.tip="Confira dados, responsáveis, rotinas e vínculos do cliente na base operacional antes de liberar a operação.";}
  return [...stages,...remaining];
}
export function assignedStages(kind:TransitionKind, assignments:TransitionAssignments, members:TransitionMember[], itemOwners:Record<string,string> = {}): Stage[] {
  return transitionStages(kind).map(stage=>({...stage,tasks:stage.tasks.map(task=>{
    const id = kind === "OFFBOARDING" && itemOwners[task.id] ? itemOwners[task.id] : assignments[task.role!];
    const fixed=kind==="OFFBOARDING"&&task.id===EXIT_RECURRENCES_TASK;
    const user=fixed?augustoMember(members):members.find(member=>member.id===id);
    if(fixed&&!user)throw new TransitionError("Cadastre e ative Augusto como colaborador para atribuir a desativação de recorrências.");
    if (!user) throw new TransitionError("Selecione responsáveis ativos desta organização para todas as etapas.");
    return {...task,responsibleId:user.id,responsibleName:user.name||user.email};
  })}));
}
export function stageUnlocked(project:Pick<Project,"stages">, stageId:string) {
  const index=project.stages.findIndex(stage=>stage.id===stageId);
  return index>=0 && project.stages.slice(0,index).every(stage=>Boolean(stage.completedAt));
}
export function canWorkTask(project:Project,stageId:string,taskId:string,userId:string) {
  const stage=project.stages.find(stage=>stage.id===stageId),task=stage?.tasks.find(task=>task.id===taskId);
  return Boolean(stage&&task&&project.status!=="COMPLETED"&&!stage.completedAt&&stageUnlocked(project,stageId)&&task.responsibleId===userId);
}
export function transitionProgress(project:Pick<Project,"stages">) {
  const value=Math.round(project.stages.reduce((sum,stage)=>sum+(stage.tasks.length?stage.tasks.filter(taskDone).length/stage.tasks.length:0)*stage.weight,0));
  return Math.max(0,Math.min(project.stages.every(stage=>stage.completedAt)?100:99,value));
}
export function transitionStatus(project:Project):Project["status"] {
  if (project.stages.every(stage=>stage.completedAt)) return "COMPLETED";
  return project.stages.some(stage=>stage.completedAt||stage.tasks.some(task=>task.status!=="NOT_STARTED"))?"IN_PROGRESS":"OPEN";
}
export type TransitionCommand = {action:"status"|"start"|"pause"|"comment"|"finishStage";stageId:string;taskId?:string;status?:Task["status"];reason?:string;content?:string};
export function applyTransitionCommand(source:Project, command:TransitionCommand, actor:{userId:string;name:string}, now:Date):Project {
  const project=structuredClone(source),stage=project.stages.find(stage=>stage.id===command.stageId);
  if (!stage) throw new TransitionError("Etapa não encontrada.",404);
  if (stage.completedAt || project.status==="COMPLETED") throw new TransitionError("Esta etapa já foi finalizada.",409);
  if (!stageUnlocked(project,stage.id)) throw new TransitionError("Conclua a etapa anterior para liberar esta seção.",409);
  if (command.action==="finishStage") {
    if (!stage.tasks.every(task=>task.responsibleId===actor.userId)) throw new TransitionError("Somente o responsável por esta etapa pode finalizá-la.",403);
    if (!stage.tasks.every(taskDone)) throw new TransitionError("Conclua os itens do checklist antes de finalizar a etapa.",409);
    stage.completedAt=now.toISOString();stage.completedBy=actor.userId;
  } else {
    const task=stage.tasks.find(task=>task.id===command.taskId);
    if (!task) throw new TransitionError("Item não encontrado.",404);
    if (task.responsibleId!==actor.userId) throw new TransitionError("Você só pode alterar os itens atribuídos a você.",403);
    const stop=()=>{if(task.runningSince){task.trackedSeconds+=Math.max(0,Math.floor((+now-+new Date(task.runningSince))/1000));task.runningSince=null;}};
    if (command.action==="status") {
      if (!command.status || !["NOT_STARTED","IN_PROGRESS","WAITING_CLIENT","BLOCKED","COMPLETED","NOT_APPLICABLE"].includes(command.status)) throw new TransitionError("Situação inválida.");
      if (command.status==="NOT_APPLICABLE" && (!command.reason?.trim() || command.reason.trim().length<5)) throw new TransitionError("Informe por que este item não se aplica.");
      stop();task.status=command.status;task.notApplicableReason=command.status==="NOT_APPLICABLE"?command.reason!.trim():undefined;
    } else if (command.action==="start") {
      if (taskDone(task)) throw new TransitionError("Reabra o item antes de iniciar o cronômetro.",409);
      if (!task.runningSince) task.runningSince=now.toISOString();task.status="IN_PROGRESS";
    } else if (command.action==="pause") stop();
    else if (command.action==="comment") {
      const content=command.content?.trim();if (!content||content.length>5000) throw new TransitionError("Informe um comentário de até 5.000 caracteres.");
      task.comments.push({author:actor.name,text:content,date:now.toISOString(),userId:actor.userId});
    } else throw new TransitionError("Ação inválida.");
  }
  project.status=transitionStatus(project);return project;
}
