"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Alert,Badge,Button,Group,Paper,ScrollArea,SimpleGrid,Stack,Table,Text,TextInput,Title} from "@mantine/core";
import {IconAlertTriangle,IconPlugConnected,IconRefresh,IconSearch} from "@tabler/icons-react";
import {FortunoLoading} from "@/components/ui/fortuno-loading";
import {healthColors,healthLabels,type IntegrationHealth} from "./health-model";
type Snapshot={checkedAt:string;items:IntegrationHealth[];recipients:string[];monitor:{lastFinishedAt:string|null;lastError:string|null}|null;incidents:Array<{id:string;title:string;createdAt:string;closedAt:string|null}>;verification?:{skipped:boolean}|null};
const date=(value:string|null)=>value?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(value)):"Sem confirmação registrada";
export function ConnectionsPanel(){
 const [data,setData]=useState<Snapshot|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(""),[search,setSearch]=useState(""),[issuesOnly,setIssuesOnly]=useState(false),[notice,setNotice]=useState("");
 const inFlight=useRef(false);
 const load=useCallback(async(manual=false)=>{
  if(inFlight.current)return;inFlight.current=true;setBusy(true);setError("");
  try{const response=await fetch("/api/settings/connections",{method:manual?"POST":"GET",cache:"no-store"});const body=await response.json();if(!response.ok)throw Error(body.error||"Falha ao consultar conexões.");setData(body);if(manual)setNotice(body.verification?.skipped?"Uma verificação já está em andamento ou foi feita há menos de 1 minuto. O painel foi atualizado.":"Verificação concluída. Falhas foram registradas nos avisos.");}
  catch(cause){setError(cause instanceof Error?cause.message:"Falha ao consultar conexões.");}
  finally{setBusy(false);inFlight.current=false;}
 },[]);
 useEffect(()=>{const first=setTimeout(()=>void load(),0);const timer=setInterval(()=>{if(document.visibilityState==="visible")void load();},60000);return()=>{clearTimeout(first);clearInterval(timer);};},[load]);
 if(!data&&busy)return <FortunoLoading label="Verificando conexões"/>;
 const monitorStale=Boolean(data?.monitor?.lastFinishedAt&&Date.parse(data.checkedAt)-Date.parse(data.monitor.lastFinishedAt)>12*60000);
 const term=search.toLocaleLowerCase("pt-BR");
 const rows=(data?.items||[]).filter(item=>(!issuesOnly||["ERROR","WARNING","UNKNOWN"].includes(item.status))&&[item.name,item.provider,item.processes,item.account||""].join(" ").toLocaleLowerCase("pt-BR").includes(term)).sort((a,b)=>Number(b.status==="ERROR")-Number(a.status==="ERROR")||Number(b.critical)-Number(a.critical)||a.provider.localeCompare(b.provider));
 return <Stack gap="lg">
  <Group justify="space-between" align="flex-start"><div><Title order={3}>Conexões e automações</Title><Text c="dimmed" size="sm">O que cada tela utiliza e onde a operação precisa de atenção.</Text></div><Button leftSection={<IconRefresh size={16}/>} loading={busy} onClick={()=>void load(true)}>Verificar agora</Button></Group>
  {error&&<Alert color="red" icon={<IconAlertTriangle/>}>{error}</Alert>}
  {notice&&<Alert color="blue" withCloseButton onClose={()=>setNotice("")}>{notice}</Alert>}
  <SimpleGrid cols={{base:1,sm:3}}>
   {[{label:"Falhas identificadas",count:data?.items.filter(i=>i.status==="ERROR").length||0,color:"red"},{label:"Principais em falha",count:data?.items.filter(i=>i.critical&&i.status==="ERROR").length||0,color:"orange"},{label:"Funcionando com confirmação",count:data?.items.filter(i=>i.status==="HEALTHY").length||0,color:"teal"}].map(card=><Paper key={card.label} withBorder p="lg" radius="md"><Text c="dimmed" size="sm">{card.label}</Text><Text fz={32} fw={700} c={card.color}>{card.count}</Text></Paper>)}
  </SimpleGrid>
  <Alert color={data?.monitor?.lastError||monitorStale?"red":"blue"} icon={<IconPlugConnected size={18}/>}>
   <Text size="sm" fw={600}>Alertas para: {data?.recipients.join(", ")||"contas Master ativas (administradores quando não houver Master)"}</Text>
   <Text size="sm">Avisos e sino do Hub · verificação automática a cada 5 minutos · um aviso por falha, encerrado quando normalizar.</Text>
   <Text size="xs" mt={5}>Última verificação automática: {date(data?.monitor?.lastFinishedAt||null)}. Horário de Brasília.</Text>
   {monitorStale&&<Text size="sm">A verificação automática está atrasada. Confira o agendamento ou use Verificar agora.</Text>}
   {data?.monitor?.lastError&&<Text size="sm">A própria verificação falhou. Clique em Verificar agora para tentar novamente.</Text>}
  </Alert>
  <Group><TextInput flex={1} miw={220} aria-label="Buscar conexão ou processo" placeholder="Buscar serviço, cliente ou processo" leftSection={<IconSearch size={16}/>} value={search} onChange={e=>setSearch(e.currentTarget.value)}/><Button variant={issuesOnly?"filled":"light"} color="orange" onClick={()=>setIssuesOnly(v=>!v)} aria-pressed={issuesOnly}>Somente atenção</Button></Group>
  <Paper withBorder radius="md"><ScrollArea><Table verticalSpacing="md" miw={900}><Table.Thead><Table.Tr><Table.Th>Conexão / conta</Table.Th><Table.Th>Telas e processos</Table.Th><Table.Th>Estado observado</Table.Th><Table.Th>Última confirmação</Table.Th><Table.Th>Ação</Table.Th></Table.Tr></Table.Thead><Table.Tbody>
   {rows.map(item=><Table.Tr key={item.id}><Table.Td maw={270}><Group gap={6}><Text size="sm" fw={600}>{item.name}</Text>{item.critical&&<Badge size="xs" color="orange" variant="light">Principal</Badge>}</Group><Text size="xs" c="dimmed">{item.provider}</Text>{item.account&&<Text size="sm" style={{overflowWrap:"anywhere"}}>{item.account}</Text>}</Table.Td><Table.Td maw={240}><Text size="sm">{item.processes}</Text></Table.Td><Table.Td maw={350}><Badge color={healthColors[item.status]} variant="light" style={{height:"auto",whiteSpace:"normal"}}>{healthLabels[item.status]}</Badge><Text size="xs" c="dimmed" mt={5}>{item.detail}</Text></Table.Td><Table.Td><Text size="xs">{date(item.confirmedAt)}</Text></Table.Td><Table.Td><Button component="a" href={item.href} size="xs" variant="subtle">{item.action}</Button></Table.Td></Table.Tr>)}
   {!rows.length&&<Table.Tr><Table.Td colSpan={5}><Text c="dimmed" ta="center">Nenhuma conexão neste filtro.</Text></Table.Td></Table.Tr>}
  </Table.Tbody></Table></ScrollArea></Paper>
  <Text size="xs" c="dimmed">Dados consultados em {date(data?.checkedAt||null)}. “Configurada” indica credencial presente, sem garantir disponibilidade ou entrega. Gmail é acompanhado pela sincronização real; relatórios, pela confirmação do Google Chat. Tokens de acesso renováveis não são tratados como desconexão.</Text>
  <Paper withBorder p="lg" radius="md"><Title order={4} mb="sm">Ocorrências recentes</Title><Stack gap="sm">{data?.incidents.length?data.incidents.map(incident=><Group key={incident.id} justify="space-between"><div><Text size="sm" fw={500}>{incident.title}</Text><Text size="xs" c="dimmed">Identificada em {date(incident.createdAt)}{incident.closedAt?" · Normalizada em "+date(incident.closedAt):""}</Text></div><Badge color={incident.closedAt?"teal":"red"}>{incident.closedAt?"Normalizada":"Em aberto"}</Badge></Group>):<Text size="sm" c="dimmed">Nenhuma falha registrada pelo monitor.</Text>}</Stack></Paper>
 </Stack>;
}
