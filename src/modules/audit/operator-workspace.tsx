"use client";
import {AuditNotice as Alert} from "./attention";
import {useEffect,useMemo,useState} from "react";
import {Accordion,Badge,Button,Checkbox,Group,Modal,Paper,SimpleGrid,Stack,Text,Textarea,Title} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {IconRefresh} from "@tabler/icons-react";
import {retiredAutomaticFinding} from "./statement-policy";
import {operatorClientGroups} from "./operator-groups";
import {OPERATOR_ACTIONABLE,operatorSuggestion,shortAuditText} from "./operator-summary";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
type Interaction={id:string;action:string;note?:string|null;user?:{name?:string|null;email?:string|null}|null};
type Finding={id:string;title:string;description:string;severity:string;status:string;ruleCode?:string|null;source?:string|null;flow?:string|null;operatorId?:string|null;supervisorNote?:string|null;dueAt?:string|null;evidence?:unknown;interactions?:Interaction[];currentStatus?:{status:string;checkedAt:string;settledAt:string|null}};
export type OperatorAudit={id:string;canReview?:boolean;referenceLabel?:string|null;periodStart?:string|null;periodEnd?:string|null;client:{id:string;name:string};supervisor?:{name?:string|null;email?:string|null}|null;findings:Finding[]};
const date=(value?:string|null)=>value?value.slice(0,10).split("-").reverse().join("/"):"—";
const actionable=(f:Finding)=>OPERATOR_ACTIONABLE.includes(f.status)&&!retiredAutomaticFinding(f);
async function fetchAudits(signal?:AbortSignal):Promise<OperatorAudit[]>{
 const response=await fetch("/api/audit?assigned=me",{cache:"no-store",signal}),body=await response.json();
 if(!response.ok)throw Error(body.error||"Não foi possível carregar suas correções.");return body.audits||[];
}
export default function OperatorAuditWorkspace({previewAudits,operatorName,canComplete=false,onCompleted}:{previewAudits?:OperatorAudit[];operatorName?:string;canComplete?:boolean;onCompleted?:()=>void}={}){
 const canAct=!previewAudits||canComplete;
 const [referenceTime,setReferenceTime]=useState(()=>Date.now());
 const [audits,setAudits]=useState<OperatorAudit[]>(previewAudits||[]),[loading,setLoading]=useState(!previewAudits),[selected,setSelected]=useState<string[]>([]),[sending,setSending]=useState(false),[error,setError]=useState("");
 const [modal,setModal]=useState<{ids:string[];note:string}|null>(null);
 const visible=useMemo(()=>audits.map(a=>({...a,findings:a.findings.filter(actionable)})).filter(a=>a.findings.length),[audits]);
 const clients=useMemo(()=>operatorClientGroups(visible),[visible]);
 const findings=visible.flatMap(a=>a.findings),ids=selected.filter(id=>findings.some(f=>f.id===id));
 async function load(){setReferenceTime(Date.now());setLoading(true);setError("");try{setAudits(await fetchAudits());}catch(cause){setError(cause instanceof Error?cause.message:"Falha na consulta.");}finally{setLoading(false);}}
 useEffect(()=>{if(previewAudits)return;const controller=new AbortController();void fetchAudits(controller.signal).then(value=>{if(!controller.signal.aborted)setAudits(value);}).catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:"Falha na consulta.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[previewAudits]);
 function toggle(id:string,checked:boolean){setSelected(current=>checked?[...new Set([...current,id])].slice(0,500):current.filter(item=>item!==id));}
 async function complete(){
  if(!modal||!canAct||sending)return;setSending(true);
  try{
   const response=await fetch("/api/audit/findings/bulk",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"COMPLETE",findingIds:modal.ids,note:modal.note})}),body=await response.json();
   if(!response.ok)throw Error(body.error||"Não foi possível finalizar os ajustes.");
   const sent=new Set(modal.ids);setAudits(current=>current.map(a=>({...a,findings:a.findings.filter(f=>!sent.has(f.id))})));setSelected(current=>current.filter(id=>!sent.has(id)));setModal(null);
   notifications.show({color:"green",title:"Enviado para conferência",message:`${body.count} ajuste(s) finalizado(s). Só voltam para a lista do responsável se o gestor devolver.`});
   onCompleted?.();
  }catch(cause){notifications.show({color:"red",title:"Correções",message:cause instanceof Error?cause.message:"Falha ao enviar."});}finally{setSending(false);}
 }
 const returned=findings.filter(f=>f.status==="RETURNED").length,overdue=findings.filter(f=>f.dueAt&&Date.parse(f.dueAt)<referenceTime).length;
 return <Stack gap="lg">
  <Group justify="space-between"><div><Text size="xs" fw={700} c="dimmed">AUDITORIA · CORREÇÕES</Text><Title order={2}>{operatorName?`Ajustes de ${operatorName}`:"Meus ajustes"}</Title><Text size="sm" c="dimmed">Aqui ficam apenas os ajustes que ainda precisam da sua ação.</Text></div>{!previewAudits&&<Button variant="default" leftSection={<IconRefresh size={16}/>} loading={loading} onClick={()=>void load()}>Atualizar</Button>}</Group>
  <SimpleGrid cols={{base:1,sm:3}}>{[{label:"Ajustes a fazer",value:findings.length},{label:"Clientes",value:clients.length},{label:"Devolvidos pelo gestor",value:returned}].map(m=><Paper withBorder p="md" radius="md" key={m.label}><Text size="xs" c="dimmed">{m.label}</Text><Text fw={800} fz={26}>{m.value}</Text></Paper>)}</SimpleGrid>
  {overdue>0&&<Text size="xs" c="orange">{overdue} ajuste(s) com prazo vencido.</Text>}
  {error&&<Alert color="red">{error}</Alert>}
  {canAct&&ids.length>0&&<Paper withBorder p="md" radius="md" style={{position:"sticky",top:8,zIndex:5,background:"var(--mantine-color-body)",borderColor:"var(--mantine-primary-color-filled)"}}><Group justify="space-between"><Text fw={700} size="sm">{ids.length} ajuste(s) selecionado(s)</Text><Group gap="xs"><Button variant="subtle" size="xs" onClick={()=>setSelected([])}>Limpar seleção</Button><Button color="green" size="sm" onClick={()=>setModal({ids,note:""})}>Finalizar em lote</Button></Group></Group><Text size="xs" c="dimmed">A justificativa será aplicada a todos os itens selecionados, mesmo de clientes diferentes.</Text></Paper>}
  {loading&&!audits.length?<FortunoLoading withinPanel variant="panel" label="Carregando correções"/>:!clients.length&&!error?<Alert color="green">Nenhum ajuste aguardando sua ação. Os itens enviados ficam com o gestor para conferência.</Alert>:<SimpleGrid cols={{base:1,md:2,xl:3}} spacing="lg" style={{alignItems:"start"}}>{clients.map(group=>{
   const groupIds=group.findings.map(f=>f.id),marked=groupIds.filter(id=>ids.includes(id)).length;
   return <Paper key={group.client.id} withBorder radius="lg" style={{overflow:"hidden",borderTop:"3px solid var(--mantine-primary-color-filled)"}}><Accordion variant="default"><Accordion.Item value={group.client.id}><Accordion.Control><Group justify="space-between" wrap="nowrap" pr="sm"><div><Text fw={750} size="sm">{group.client.name}</Text><Text size="xs" c="dimmed">{group.audits.length} auditoria(s) · {group.findings.length} ajuste(s) a fazer</Text></div><Badge variant="light">{group.findings.length}</Badge></Group></Accordion.Control><Accordion.Panel>
    {canAct&&<Checkbox size="xs" mb="md" label={`Selecionar ajustes deste cliente${marked?` (${marked})`:""}`} checked={marked===groupIds.length} indeterminate={marked>0&&marked<groupIds.length} onChange={e=>{const checked=e.currentTarget.checked;setSelected(current=>checked?[...new Set([...current,...groupIds])].slice(0,500):current.filter(id=>!groupIds.includes(id)));}}/>}
    <Stack gap="md">{group.findings.map(f=>{const audit=group.audits.find(a=>a.findings.some(item=>item.id===f.id));const evidence=Array.isArray(f.evidence)?f.evidence.filter((v):v is {label:string;value:string}=>!!v&&typeof v==="object"&&typeof v.label==="string"&&typeof v.value==="string"):[];
     return <Paper key={f.id} withBorder radius="md" p="md" style={{borderColor:ids.includes(f.id)?"var(--mantine-primary-color-filled)":undefined}}><Stack gap="sm">
      <Group justify="space-between" align="flex-start" wrap="nowrap">{canAct&&<Checkbox aria-label={`Selecionar ajuste: ${f.title}`} checked={ids.includes(f.id)} onChange={e=>toggle(f.id,e.currentTarget.checked)}/>}<Text fw={700} size="sm" style={{flex:1}}>{f.title}</Text>{f.status==="RETURNED"&&<Badge color="orange" size="xs">Devolvido</Badge>}</Group>
      <div><Text size="xs" fw={700} c="dimmed">O QUE CONFERIR</Text><Text size="sm">{f.currentStatus?.status==="SETTLED"?"Havia uma pendência no fechamento auditado. Na consulta posterior, o Conta Azul informou quitação. Confira e registre a evidência.":shortAuditText(f.description)}</Text></div>
      <Paper p="sm" radius="sm" bg="var(--mantine-primary-color-light)"><Text size="xs" fw={700}>COMO AJUSTAR</Text><Text size="sm">{f.currentStatus?.status==="SETTLED"?"Informe a data real da quitação e o comprovante. Preserve o histórico do fechamento e finalize esta validação; não faça novo pagamento ou cobrança.":operatorSuggestion(f)}</Text></Paper>
      {f.currentStatus&&<Text size="xs" c={f.currentStatus.status==="SETTLED"?"teal":"dimmed"}>Consulta de {date(f.currentStatus.checkedAt)}: {f.currentStatus.status==="SETTLED"?`quitação informada${f.currentStatus.settledAt?" em "+date(f.currentStatus.settledAt):""}`:f.currentStatus.status==="OPEN"?"ainda em aberto":"situação não confirmada; conferir no CA"}.</Text>}
      {f.status==="RETURNED"&&f.interactions?.filter(i=>i.action==="RETURN").at(-1)?.note&&<Alert color="orange" py="xs" title="Devolutiva do gestor">{f.interactions.filter(i=>i.action==="RETURN").at(-1)!.note}</Alert>}
      <Text size="xs" c="dimmed">{f.flow==="PAYABLE"?"A pagar":f.flow==="RECEIVABLE"?"A receber":"Geral"} · Prazo: {date(f.dueAt)}</Text>
      <details><summary style={{cursor:"pointer",fontSize:12,color:"var(--mantine-color-dimmed)"}}>Ver contexto e histórico</summary><Stack gap="xs" mt="xs"><Text size="xs">Período: {date(audit?.periodStart)} a {date(audit?.periodEnd)}</Text><Text size="xs">{f.description}</Text>{f.supervisorNote&&<Text size="xs"><b>Orientação:</b> {f.supervisorNote}</Text>}{evidence.map((e,i)=><Text size="xs" key={i}><b>{e.label}:</b> {e.value}</Text>)}{f.interactions?.filter(i=>i.note).map(i=><Text size="xs" key={i.id}><b>{i.user?.name||"Equipe"}:</b> {i.note}</Text>)}</Stack></details>
      {canAct&&<Button color="green" size="xs" onClick={()=>setModal({ids:[f.id],note:""})}>Feito</Button>}
     </Stack></Paper>;
    })}</Stack>
   </Accordion.Panel></Accordion.Item></Accordion></Paper>;
  })}</SimpleGrid>}
  <Modal opened={!!modal} onClose={()=>{if(!sending)setModal(null);}} title={modal&&modal.ids.length>1?"Finalizar ajustes em lote":"Finalizar ajuste"} centered><Stack><Text size="sm">{modal?.ids.length} ajuste(s). Após o envio, os itens saem da sua lista e seguem para conferência do gestor.</Text><Textarea label="Justificativa / o que foi feito" required minRows={4} maxLength={10000} value={modal?.note||""} onChange={e=>{const note=e.currentTarget.value;setModal(current=>current?{...current,note}:null);}}/><Button color="green" loading={sending} disabled={!modal?.note.trim()} onClick={()=>void complete()}>Finalizar e enviar</Button></Stack></Modal>
 </Stack>;
}
