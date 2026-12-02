"use client";
import {useState} from "react";
import {Alert,Button,Group,Modal,Select,SimpleGrid,Stack,Text,Textarea,TextInput} from "@mantine/core";
import type {Project,TransitionMember} from "./project-types";
import {augustoMember,EXIT_RECURRENCES_TASK} from "./transition-workflow";
export function ProjectEditDialog({project,members,onClose,onSaved}:{project:Project;members:TransitionMember[];onClose:()=>void;onSaved:(project:Project)=>void}){
  const [form,setForm]=useState({companyName:project.companyName,tradeName:project.tradeName,cnpj:project.cnpj,contactName:project.contactName,contactPhone:project.contactPhone,contactEmail:project.contactEmail,team:project.team,startDate:project.startDate,expectedEndDate:project.expectedEndDate,notes:project.notes});
  const [stageOwners,setOwners]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const options=members.map(member=>({value:member.id,label:member.name||member.email}));
  async function save(){setBusy(true);setError("");try{
    const response=await fetch(`/api/onboarding/projects/${project.id}/configuration`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form,stageOwners,expectedUpdatedAt:project.updatedAt})});
    const data=await response.json();if(!response.ok)throw Error(data.error||"Não foi possível editar.");onSaved(data.project);onClose();
  }catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível editar.");}finally{setBusy(false);}}
  const set=(key:keyof typeof form,value:string)=>setForm(current=>({...current,[key]:value}));
  return <Modal opened title="Editar processo · Master" size="xl" onClose={()=>!busy&&onClose()} closeOnEscape={!busy} closeOnClickOutside={!busy} withCloseButton={!busy}><Stack gap="lg">
    <Text size="sm" c="dimmed">Checks, comentários, documentos e histórico são preservados. Na troca de responsável, o cronômetro em execução é pausado e seu tempo é mantido.</Text>
    {error&&<Alert color="red">{error}</Alert>}
    <SimpleGrid cols={{base:1,sm:2}}>{([['companyName','Empresa'],['tradeName','Nome fantasia'],['cnpj','CNPJ'],['contactName','Contato'],['contactPhone','Telefone'],['contactEmail','E-mail'],['team','Equipe']] as const).map(([key,label])=><TextInput key={key} label={label} value={form[key]} disabled={busy} onChange={event=>set(key,event.currentTarget.value)}/>)}<TextInput type="date" label="Data de início" value={form.startDate} disabled={busy} onChange={event=>set('startDate',event.currentTarget.value)}/><TextInput type="date" label="Conclusão prevista" value={form.expectedEndDate} disabled={busy} onChange={event=>set('expectedEndDate',event.currentTarget.value)}/></SimpleGrid>
    <Textarea label="Observações do processo" value={form.notes} disabled={busy} onChange={event=>set('notes',event.currentTarget.value)}/>
    <Text fw={700}>Responsáveis das etapas</Text>
    {project.stages.map((stage,index)=>{const fixed=project.workflowType==='OFFBOARDING'&&stage.tasks.some(task=>task.id===EXIT_RECURRENCES_TASK),owners=[...new Set(stage.tasks.map(task=>task.responsibleId))],current=owners.length===1?owners[0]:null;
      return <Select searchable key={stage.id} label={`${index+1}. ${stage.name}`} description={fixed?'Sempre Augusto':current&&!members.some(member=>member.id===current)?'Responsável atual inativo. Selecione um novo responsável.':!current?'Selecione para atribuir todos os itens desta etapa.':undefined} data={options} value={fixed?augustoMember(members)?.id||null:stageOwners[stage.id]||current||null} disabled={busy||fixed} onChange={value=>value&&setOwners(previous=>({...previous,[stage.id]:value}))}/>;})}
    <Group justify="flex-end"><Button variant="default" disabled={busy} onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={()=>void save()}>Salvar alterações</Button></Group>
  </Stack></Modal>;
}
