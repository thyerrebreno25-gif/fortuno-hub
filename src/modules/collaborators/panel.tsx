'use client';
import {useDeferredValue,useEffect,useMemo,useState} from 'react';
import {Alert,Avatar,Badge,Button,Group,NumberInput,Paper,Progress,Select,SimpleGrid,Stack,Table,Text,TextInput,Title} from '@mantine/core';
import {FortunoLoading} from '@/components/ui/fortuno-loading';
import {capacityReading} from './effort';
import type {CollaboratorPanelData} from './model';
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const duration=(seconds:number)=>`${Math.floor(seconds/3600)}h ${String(Math.floor(seconds%3600/60)).padStart(2,'0')}min`;
const labels={OVERLOAD:'Sinal de sobrecarga',INCOMPLETE:'Estimativa incompleta',ATTENTION:'Capacidade próxima do limite',WITHIN_REFERENCE:'Dentro da referência'};
const colors={OVERLOAD:'red',INCOMPLETE:'gray',ATTENTION:'orange',WITHIN_REFERENCE:'teal'};
export function CollaboratorPanel({initialData}:{initialData?:CollaboratorPanelData}){
 const [remote,setRemote]=useState<CollaboratorPanelData|null>(null),[from,setFrom]=useState(initialData?.period.from||day()),[to,setTo]=useState(initialData?.period.to||day()),[selected,setSelected]=useState<string|null>(null),[department,setDepartment]=useState<string|null>(null),[search,setSearch]=useState(''),[capacity,setCapacity]=useState<number|string>(8),[busy,setBusy]=useState(!initialData),[error,setError]=useState('');
 useEffect(()=>{
  if(initialData)return;const controller=new AbortController();
  void fetch('/api/collaborators?'+new URLSearchParams({from,to}),{signal:controller.signal,cache:'no-store'}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);if(!controller.signal.aborted){setRemote(body);setError('');}}).catch(error=>{if(!controller.signal.aborted)setError(error.message);}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return()=>controller.abort();
 },[from,to,initialData]);
 const data=initialData||remote,query=useDeferredValue(search.toLocaleLowerCase('pt-BR'));
 const rows=useMemo(()=>data?.people.filter(row=>(!department||row.departments.includes(department))&&row.name.toLocaleLowerCase('pt-BR').includes(query))||[],[data,department,query]);
 const active=rows.find(row=>row.id===selected),scoped=active?[active]:rows,available=(Number(capacity)||8)*3600*(data?.period.workingDays||0);
 const unknown=scoped.reduce((sum,row)=>sum+row.unknownActivities,0),recorded=scoped.reduce((sum,row)=>sum+row.seconds,0),remaining=scoped.reduce((sum,row)=>sum+row.remainingSeconds,0);
 const readings=rows.map(row=>({row,...capacityReading(row.seconds,row.remainingSeconds,row.unknownActivities,available)}));
 if(!data&&busy)return <FortunoLoading/>;
 return <Stack gap="lg">
  <Group justify="space-between" align="flex-start"><div><Text tt="uppercase" c="dimmed" size="xs">Pessoas · esforço · capacidade</Text><Title order={2}>Carga de trabalho da equipe</Title><Text c="dimmed" size="sm">Entenda onde a demanda exige mais tempo e onde há sinais de sobrecarga.</Text></div><Group>
   <TextInput type="date" label="De" value={from} disabled={Boolean(initialData)} onChange={event=>{setBusy(true);setSelected(null);setFrom(event.currentTarget.value);}}/>
   <TextInput type="date" label="Até" value={to} disabled={Boolean(initialData)} onChange={event=>{setBusy(true);setSelected(null);setTo(event.currentTarget.value);}}/>
  </Group></Group>
  {initialData&&<Alert>Prévia demonstrativa: compare 10 atividades rápidas (5h de demanda) com 5 demoradas (10h). A referência é de 8h por pessoa.</Alert>}
  {error&&<Alert color="red">{error}</Alert>}
  <SimpleGrid cols={{base:2,lg:4}}>{[
   {label:'Demanda em horas',value:(unknown?'≥ ':'')+duration(recorded+remaining),description:'Registrado + esforço restante estimado',color:'blue'},
   {label:'Capacidade de referência',value:duration(available*scoped.length),description:`${data?.period.workingDays||0} dia(s) útil(eis) · ${capacity}h por pessoa/dia`,color:'teal'},
   {label:'Tempo já registrado',value:duration(recorded),description:'Inclui atividades avulsas',color:'cyan'},
   {label:'Sinais de sobrecarga',value:String(scoped.filter(row=>capacityReading(row.seconds,row.remainingSeconds,row.unknownActivities,available).signal==='OVERLOAD').length),description:'Pessoas cuja demanda conhecida supera a capacidade',color:'red'},
  ].map(card=><Paper withBorder radius="lg" p="lg" key={card.label}><Text size="sm" c="dimmed">{card.label}</Text><Text size="30px" fw={750} c={card.color}>{card.value}</Text><Text size="xs" c="dimmed">{card.description}</Text></Paper>)}</SimpleGrid>
  {unknown>0&&<Alert color="orange">{unknown} atividade(s) sem estimativa de esforço restante. Os totais em horas são parciais: não permitem afirmar que existe capacidade livre.</Alert>}
  <Group grow><TextInput label="Buscar colaborador" placeholder="Nome" value={search} onChange={event=>setSearch(event.currentTarget.value)}/><Select label="Departamento" clearable placeholder="Todos" value={department} data={[...new Set(data?.people.flatMap(row=>row.departments)||[])].sort()} onChange={value=>{setSelected(null);setDepartment(value);}}/><NumberInput label="Capacidade de referência · horas/dia útil" min={1} max={24} step={.5} value={capacity} onChange={setCapacity}/></Group>
  <Paper withBorder radius="lg" p="lg">
   <Group justify="space-between" mb="md"><div><Title order={3}>Carga por colaborador</Title><Text size="sm" c="dimmed">A comparação usa horas de esforço. Quantidades e conclusões aparecem apenas como contexto.</Text></div>{active&&<Button variant="subtle" onClick={()=>setSelected(null)}>Ver equipe</Button>}</Group>
   <Table.ScrollContainer minWidth={1050}><Table verticalSpacing="md" highlightOnHover><Table.Thead><Table.Tr><Table.Th>Colaborador / departamento</Table.Th><Table.Th>Atividades</Table.Th><Table.Th>Horas registradas</Table.Th><Table.Th>Esforço restante</Table.Th><Table.Th>Carga × capacidade</Table.Th><Table.Th>Pontos de atenção</Table.Th></Table.Tr></Table.Thead><Table.Tbody>
    {readings.map(({row,percentage,incomplete,signal,overloadSeconds})=><Table.Tr key={row.id} bg={selected===row.id?'var(--mantine-primary-color-light)':undefined}>
     <Table.Td><button type="button" onClick={()=>setSelected(selected===row.id?null:row.id)} style={{display:'flex',alignItems:'center',gap:12,background:'none',border:0,color:'inherit',textAlign:'left',cursor:'pointer'}} aria-pressed={selected===row.id}><Avatar src={row.avatar} radius="xl" name={row.name} color="initial"/><div><Text fw={650} size="sm">{row.name}</Text><Text size="xs" c="dimmed">{row.departments.join(' · ')||'Departamento não definido'}</Text></div></button></Table.Td>
     <Table.Td><Text size="sm">{row.planned} previstas no período</Text><Text size="xs" c="dimmed">{row.completed} finalizadas · {row.open} em aberto</Text></Table.Td>
     <Table.Td>{duration(row.seconds)}</Table.Td><Table.Td><Text size="sm">{incomplete?'≥ ':''}{duration(row.remainingSeconds)}</Text>{incomplete&&<Text size="xs" c="orange">{row.unknownActivities} sem estimativa</Text>}</Table.Td>
     <Table.Td miw={180}><Group justify="space-between" gap="xs"><Text size="sm" fw={700} c={colors[signal]}>{percentage===null?'Sem capacidade prevista':`${incomplete?'≥ ':''}${percentage}%`}</Text><Text size="xs" c="dimmed">{duration(available)}</Text></Group><Progress mt={6} value={Math.min(100,percentage||0)} color={colors[signal]} size="sm"/><Text size="xs" mt={5} c={colors[signal]}>{labels[signal]}</Text>{overloadSeconds>0&&<Text size="xs" c="red">{duration(overloadSeconds)} além da referência</Text>}</Table.Td>
     <Table.Td><Group gap={5}>{row.blocked>0&&<Badge color="orange" variant="light">{row.blocked} impedida(s)</Badge>}{row.longTimers>0&&<Badge color="yellow" variant="light">Conferir cronômetro</Badge>}{row.unknownActivities>0&&<Badge color="gray" variant="light">Revisar estimativas</Badge>}</Group></Table.Td>
    </Table.Tr>)}
   </Table.Tbody></Table></Table.ScrollContainer>
   <Text size="xs" c="dimmed" mt="md">Demanda = tempo registrado no período + esforço restante das atividades abertas até o fim do período, incluindo pendências anteriores. A capacidade é uma referência ajustável. Não é uma avaliação de desempenho ou de entregas.</Text>
  </Paper>
  <Paper withBorder radius="lg" p="lg"><Title order={3}>{active?'Onde está o esforço de '+active.name:'Onde está o esforço da equipe'}</Title><Text size="sm" c="dimmed" mt={4}>Tempo por tipo de atividade, para distinguir poucas tarefas demoradas de muitas tarefas rápidas.</Text>
   <Table.ScrollContainer minWidth={760}><Table mt="md" verticalSpacing="sm"><Table.Thead><Table.Tr><Table.Th>Pessoa / atividade</Table.Th><Table.Th>Quantidade</Table.Th><Table.Th>Tempo registrado</Table.Th><Table.Th>Média apontada por atividade</Table.Th><Table.Th>Restante estimado</Table.Th></Table.Tr></Table.Thead><Table.Tbody>{scoped.flatMap(person=>person.composition.map((group,index)=><Table.Tr key={person.id+':'+index}><Table.Td><Text size="sm" fw={600}>{group.name}</Text><Text size="xs" c="dimmed">{person.name}</Text></Table.Td><Table.Td>{group.activities}</Table.Td><Table.Td>{duration(group.recordedSeconds)}</Table.Td><Table.Td>{group.timedActivities?duration(group.recordedSeconds/group.timedActivities):'Sem apontamentos'}</Table.Td><Table.Td>{group.unknown?'≥ ':''}{duration(group.remainingSeconds)}{group.unknown>0&&<Text size="xs" c="dimmed">{group.unknown} sem base</Text>}</Table.Td></Table.Tr>))}</Table.Tbody></Table></Table.ScrollContainer>
   <Text size="xs" c="dimmed" mt="md">A média apontada inclui atividades em execução e serve para observar o uso do tempo; a previsão usa atividades concluídas com cronômetro.</Text>
  </Paper>
  <Paper withBorder radius="lg" p="lg"><Title order={3}>Esforço das atividades em aberto{active?' · '+active.name:''}</Title><Text size="sm" c="dimmed" mt={4}>Referência: mediana dos últimos 90 dias, com ao menos 3 atividades concluídas e cronometradas. Prioriza o mesmo cliente e processo; na falta, usa o processo da carteira visível.</Text>
   <Table.ScrollContainer minWidth={900}><Table mt="md" verticalSpacing="sm"><Table.Thead><Table.Tr><Table.Th>Atividade / cliente</Table.Th><Table.Th>Responsável</Table.Th><Table.Th>Referência histórica</Table.Th><Table.Th>Tempo já aplicado</Table.Th><Table.Th>Esforço restante</Table.Th></Table.Tr></Table.Thead><Table.Tbody>{scoped.flatMap(person=>person.effort.map(task=><Table.Tr key={task.id}><Table.Td><Text size="sm" fw={600}>{task.title}</Text><Text size="xs" c="dimmed">{task.client.name}</Text>{task.blockedReason&&task.status==='BLOCKED'&&<Text size="xs" c="orange">Impedimento: {task.blockedReason}</Text>}</Table.Td><Table.Td>{person.name}</Table.Td><Table.Td>{task.referenceSeconds===null?'Histórico insuficiente':<><Text size="sm">{duration(task.referenceSeconds)}</Text><Text size="xs" c="dimmed">{task.samples} amostras · {task.referenceScope==='CLIENT_PROCESS'?'cliente + processo':'processo'}</Text></>}</Table.Td><Table.Td>{duration(task.workedSeconds||0)}</Table.Td><Table.Td>{task.remainingSeconds===null?<Text size="sm" c="orange">{task.beyondReference?'Ultrapassou a referência; revisar':'Sem estimativa'}</Text>:duration(task.remainingSeconds)}</Table.Td></Table.Tr>)).slice(0,100)}</Table.Tbody></Table></Table.ScrollContainer>
   {scoped.reduce((sum,person)=>sum+person.effort.length,0)>100&&<Text size="xs" c="dimmed">Detalhe limitado às primeiras 100 atividades. Os totais incluem todas; filtre um colaborador para aprofundar.</Text>}
  </Paper>
 </Stack>;
}
