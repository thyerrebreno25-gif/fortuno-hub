"use client";
import {useState} from "react";
import {Alert,Button,Checkbox,Divider,Group,Modal,NumberInput,Select,SimpleGrid,Stack,Text,Textarea,TextInput} from "@mantine/core";
import type {Project,TransitionAssignments,TransitionClient,TransitionKind,TransitionMember,TransitionRole} from "./project-types";
import {augustoMember,EXIT_RECURRENCES_TASK,transitionRoleLabels,transitionStages} from "./transition-workflow";
import {operationToday} from "@/modules/operations/activity-deadline";

export function TransitionCreateDialog({members,clients,initialKind,onClose,onCreated}:{members:TransitionMember[];clients:TransitionClient[];initialKind:TransitionKind;onClose:()=>void;onCreated:(project:Project)=>void}) {
  const augusto=augustoMember(members);
  const [kind,setKind]=useState<TransitionKind>(initialKind);
  const [roles,setRoles]=useState<TransitionAssignments>({commercial:"",financial:augusto?.id||"",supervisor:"",operator:"",manager:""});
  const [form,setForm]=useState({clientId:"",companyName:"",tradeName:"",cnpj:"",contactName:"",contactPhone:"",contactEmail:"",team:"",startDate:operationToday(),expectedEndDate:"",notes:""});
  const [registration,setRegistration]=useState({segment:"",taxRegime:"",address:"",scope:"",monthlyFee:"",implementationFee:"",billingDay:""});
  const [itemOwners,setItemOwners]=useState<Record<string,string>>({}),[handoverReceived,setHandoverReceived]=useState(false);
  const [stageDays,setStageDays]=useState<Record<string,number>>({});
  const stages=transitionStages(kind);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const options=members.map(member=>({value:member.id,label:member.name||member.email}));
  const set=(key:keyof typeof form,value:string)=>setForm(current=>({...current,[key]:value}));
  function setRole(role:TransitionRole,id:string|null){setRoles(current=>({...current,[role]:id||"",...(role==="supervisor"?{operator:current.operator||id||"",manager:current.manager||id||""}:{})}));}
  function chooseClient(id:string|null){const client=clients.find(client=>client.id===id);if(!client){set("clientId","");return;}setForm(current=>({...current,clientId:client.id,companyName:client.name,cnpj:client.document||"",team:client.serviceSquad==="SQUAD_1"?"Força Tática Financeira":client.serviceSquad==="SQUAD_2"?"Elite do Fluxo":current.team}));if(client.operationLeaderId&&members.some(member=>member.id===client.operationLeaderId))setRole("supervisor",client.operationLeaderId);}
  async function save(){setBusy(true);setError("");try{
    const suggested=new Date(form.startDate+"T12:00:00Z");suggested.setUTCDate(suggested.getUTCDate()+30);
    const end=form.expectedEndDate||(kind==="ONBOARDING"?suggested.toISOString().slice(0,10):"");
    if(!end)throw new Error("Informe a data de corte do offboarding.");
    const response=await fetch("/api/onboarding/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form,clientId:form.clientId||null,expectedEndDate:end,workflowType:kind,assignments:roles,itemOwners,registration,handoverReceived,stageDays})});
    const result=await response.json();if(!response.ok)throw new Error(result.error||"Não foi possível criar o processo.");onCreated(result.project);
  }catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível criar o processo.");}finally{setBusy(false);}}
  const missing=stages.some(stage=>!Number.isInteger(stageDays[stage.id])||stageDays[stage.id]<1||stageDays[stage.id]>365)||!form.companyName.trim()||!form.cnpj.trim()||!form.team||!form.startDate||!roles.financial||!roles.supervisor||!roles.operator||!roles.manager||(kind==="ONBOARDING"?!roles.commercial:!form.expectedEndDate||!augusto);
  return <Modal opened onClose={()=>!busy&&onClose()} title={kind==="ONBOARDING"?"Novo onboarding":"Novo offboarding"} size="xl" closeOnClickOutside={!busy} closeOnEscape={!busy} withCloseButton={!busy}>
    <Stack gap="lg">
      <Select label="Tipo de processo" data={[{value:"ONBOARDING",label:"Entrada do cliente · Onboarding"},{value:"OFFBOARDING",label:"Saída do cliente · Offboarding"}]} value={kind} onChange={value=>{setKind(value as TransitionKind);setItemOwners({});setStageDays({});}} disabled={busy}/>
      <Alert color="blue">{kind==="ONBOARDING"?"Comercial → Financeiro interno → Supervisor e operação. Cada etapa concluída libera a próxima.":"Devolução da operação em oito passos, com um responsável por item e liberação em sequência."}</Alert>
      {error&&<Alert color="red">{error}</Alert>}
      <Select clearable searchable label={kind==="OFFBOARDING"?"Cliente da saída":"Cliente já cadastrado (opcional)"} description={kind==="OFFBOARDING"?"O cliente ficará com status Saída ao criar este processo.":"Ao criar o onboarding, o cadastro do cliente é criado ou vinculado automaticamente pelo CNPJ."} placeholder="Selecione para preencher os dados disponíveis" data={clients.map(client=>({value:client.id,label:client.name}))} value={form.clientId||null} onChange={chooseClient} disabled={busy}/>
      <SimpleGrid cols={{base:1,sm:2}}>
        <TextInput required label="Razão social / empresa" value={form.companyName} onChange={event=>set("companyName",event.currentTarget.value)} disabled={busy}/>
        <TextInput label="Nome fantasia" value={form.tradeName} onChange={event=>set("tradeName",event.currentTarget.value)} disabled={busy}/>
        <TextInput required label="CNPJ" value={form.cnpj} onChange={event=>set("cnpj",event.currentTarget.value)} maxLength={18} disabled={busy}/>
        <TextInput label="Contato do cliente (opcional)" value={form.contactName} onChange={event=>set("contactName",event.currentTarget.value)} disabled={busy}/>
        <TextInput label="Telefone / celular (opcional)" value={form.contactPhone} onChange={event=>set("contactPhone",event.currentTarget.value)} disabled={busy}/>
        <TextInput type="email" label="E-mail (opcional)" value={form.contactEmail} onChange={event=>set("contactEmail",event.currentTarget.value)} disabled={busy}/>
        <TextInput label="Segmento / atividade" value={registration.segment} onChange={event=>setRegistration({...registration,segment:event.currentTarget.value})} disabled={busy}/>
        <TextInput label="Regime tributário" value={registration.taxRegime} onChange={event=>setRegistration({...registration,taxRegime:event.currentTarget.value})} disabled={busy}/>
      </SimpleGrid>
      <TextInput label="Endereço" value={registration.address} onChange={event=>setRegistration({...registration,address:event.currentTarget.value})} disabled={busy}/>
      <Textarea label="Escopo contratado" value={registration.scope} onChange={event=>setRegistration({...registration,scope:event.currentTarget.value})} disabled={busy}/>
      <SimpleGrid cols={{base:1,sm:3}}>{([['monthlyFee','Mensalidade contratada'],['implementationFee','Taxa de implantação'],['billingDay','Dia de vencimento da cobrança']] as const).map(([key,label])=><TextInput key={key} label={label} value={registration[key]} onChange={event=>setRegistration({...registration,[key]:event.currentTarget.value})} disabled={busy}/>)}</SimpleGrid>
      <Divider label="Responsáveis reais por etapa"/>
      <SimpleGrid cols={{base:1,sm:2}}>
        {kind==="ONBOARDING"&&<Select required searchable label="Responsável comercial" data={options} value={roles.commercial||null} onChange={id=>setRole("commercial",id)} disabled={busy}/>}
        <Select required searchable label="Responsável financeiro interno" description="Augusto é sugerido quando identificado no cadastro de colaboradores." data={options} value={roles.financial||null} onChange={id=>setRole("financial",id)} disabled={busy}/>
        <Select required searchable label="Supervisor responsável" data={options} value={roles.supervisor||null} onChange={id=>setRole("supervisor",id)} disabled={busy}/>
        <Select required searchable label="Responsável operacional" description="Pode ser o supervisor ou um operador da squad." data={options} value={roles.operator||null} onChange={id=>setRole("operator",id)} disabled={busy}/>
        <Select required searchable label="Responsável gerencial" data={options} value={roles.manager||null} onChange={id=>setRole("manager",id)} disabled={busy}/>
        <Select required label="Equipe / squad" data={["Força Tática Financeira","Elite do Fluxo"]} value={form.team||null} onChange={value=>set("team",value||"")} disabled={busy}/>
      </SimpleGrid>
      {kind==="ONBOARDING"?<Checkbox label="O repasse comercial já foi concluído antes da abertura" checked={handoverReceived} onChange={event=>setHandoverReceived(event.currentTarget.checked)} disabled={busy}/>:<Stack gap="sm"><Text fw={700}>Responsável de cada item da saída</Text>{transitionStages("OFFBOARDING").map((stage,index)=>{const task=stage.tasks[0];return <Select key={task.id} required searchable label={`${index+1}. ${task.title}`} description={task.id===EXIT_RECURRENCES_TASK?"Sempre Augusto · responsável fixo":transitionRoleLabels[task.role!]} data={options} value={task.id===EXIT_RECURRENCES_TASK?augusto?.id||null:itemOwners[task.id]||roles[task.role!]||null} onChange={id=>setItemOwners(current=>({...current,[task.id]:id||roles[task.role!]}))} disabled={busy||task.id===EXIT_RECURRENCES_TASK}/>;})}{!augusto&&<Alert color="orange">Cadastre e ative Augusto para criar o offboarding. A segunda etapa é de responsabilidade fixa dele.</Alert>}</Stack>}
      <SimpleGrid cols={{base:1,sm:2}}><TextInput required type="date" label="Data de início" value={form.startDate} onChange={event=>set("startDate",event.currentTarget.value)} disabled={busy}/><TextInput required={kind==="OFFBOARDING"} type="date" placeholder={kind==="ONBOARDING"?"Calculada ao criar o processo":undefined} label={kind==="OFFBOARDING"?"Data de corte / conclusão":"Conclusão prevista"} description={kind==="ONBOARDING"?"Calculada automaticamente pela soma dos prazos das etapas.":"Defina o prazo aprovado para devolução da operação."} value={form.expectedEndDate} onChange={event=>set("expectedEndDate",event.currentTarget.value)} disabled={busy||kind==="ONBOARDING"}/></SimpleGrid>
      <Divider label="Prazo de cada etapa"/>
      <Text size="sm" c="dimmed">Dias úteis após a liberação de cada etapa, excluindo fins de semana e os feriados do Hub. A próxima etapa começa a contar quando a anterior for finalizada.</Text>
      <Text size="sm" fw={600}>Prazo total planejado: {stages.reduce((total,stage)=>total+(stageDays[stage.id]||0),0)} dias úteis</Text>
      <SimpleGrid cols={{base:1,sm:2}}>{stages.map((stage,index)=><NumberInput key={stage.id} required label={`${index+1}. ${stage.name}`} suffix=" dias úteis" min={1} max={365} allowDecimal={false} allowNegative={false} value={stageDays[stage.id]??""} onChange={value=>setStageDays(current=>({...current,[stage.id]:Number(value)}))} disabled={busy}/>)}</SimpleGrid>
      <Textarea label={kind==="OFFBOARDING"?"Motivo da saída / orientações":"Observações iniciais / passagem de bastão"} minRows={3} value={form.notes} onChange={event=>set("notes",event.currentTarget.value)} disabled={busy}/>
      <Text size="xs" c="dimmed">Após criar, anexe o contrato e os documentos nas atividades correspondentes. Somente o responsável pode alterar sua etapa liberada.</Text>
      <Group justify="flex-end"><Button variant="default" disabled={busy} onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={Boolean(missing)} onClick={()=>void save()}>Criar {kind==="ONBOARDING"?"onboarding":"offboarding"}</Button></Group>
    </Stack>
  </Modal>;
}
