
"use client";
import {useEffect,useState} from "react";
import {Alert,Button,Group,Paper,Select,Stack,Switch,Text,Title} from "@mantine/core";
import {REPORT_TEAMS,type ReportTeam} from "./team-report-model";
type Space={name:string;displayName:string};
type Config={team:ReportTeam;spaceName:string;destinationName:string;enabled:boolean;last:{day:string;status:string;lastError:string|null}|null};
export function TeamReportSettings({spaces,connected,day,onLoadSpaces}:{spaces:Space[];connected:boolean;day:string;onLoadSpaces:()=>void}){
 const [configs,setConfigs]=useState<Config[]>([]),[drafts,setDrafts]=useState<Partial<Record<ReportTeam,{spaceName:string|null;enabled:boolean}>>>({}),[loading,setLoading]=useState(true),[busy,setBusy]=useState<ReportTeam|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("");
 useEffect(()=>{const controller=new AbortController();void fetch("/api/management/operator-report/teams",{cache:"no-store",signal:controller.signal}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error);if(!controller.signal.aborted)setConfigs(b.teams);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Não foi possível consultar.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[]);
 async function save(team:ReportTeam,spaceName:string|null,enabled:boolean){
  if(!spaceName||busy)return;setBusy(team);setError("");setNotice("");
  try{const r=await fetch("/api/management/operator-report/teams",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({team,spaceName,enabled})}),b=await r.json();if(!r.ok)throw Error(b.error);setConfigs(b.teams);setDrafts(current=>{const next={...current};delete next[team];return next;});setNotice(team+(enabled?": resumo das 13h ativado.":": envio pausado."));}catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.");}finally{setBusy(null);}
 }
 const normalized=(value:string)=>value.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
 return <Paper withBorder p="lg" radius="lg"><Stack gap="md"><Title order={3}>Resumo das 13h nos grupos dos times</Title><Text size="sm" c="dimmed">Segunda a sexta, às 13h de Brasília. Cada grupo recebe somente sua imagem, sem link de dashboard. Os envios da gestão continuam separados.</Text>{error&&<Alert color="red">{error}</Alert>}{notice&&<Alert color="teal">{notice}</Alert>}<Button variant="default" onClick={onLoadSpaces} disabled={!connected||Boolean(busy)}>Carregar grupos do Google Chat</Button>
 {REPORT_TEAMS.map(team=>{
  const config=configs.find(c=>c.team===team),matches=spaces.filter(s=>normalized(s.displayName).endsWith(normalized(team))),draft=drafts[team],spaceName=draft?.spaceName??config?.spaceName??(matches.length===1?matches[0].name:null),enabled=draft?.enabled??config?.enabled??true;
  const options=Array.from(new Map([...(config?[{name:config.spaceName,displayName:config.destinationName}]:[]),...spaces].map(s=>[s.name,{value:s.name,label:s.displayName}])).values());
  return <Paper key={team} withBorder p="md" radius="md"><Stack gap="sm"><Text fw={700}>{team}</Text><Select searchable label={"Grupo · "+team} value={spaceName} data={options} disabled={loading||Boolean(busy)} onChange={value=>setDrafts(current=>({...current,[team]:{spaceName:value,enabled}}))}/><Switch label="Enviar automaticamente às 13h" checked={enabled} disabled={loading||Boolean(busy)} onChange={e=>{const checked=e.currentTarget.checked;setDrafts(current=>({...current,[team]:{spaceName,enabled:checked}}));}}/><Group><Button disabled={loading||!connected||!spaceName||Boolean(busy)} loading={busy===team} onClick={()=>void save(team,spaceName,enabled)}>Salvar envio do time</Button><Button component="a" variant="light" target="_blank" href={`/api/management/operator-report/image?kind=SERVICE&day=${day}&team=${encodeURIComponent(team)}&inline=1`}>Ver imagem deste time</Button></Group>{config?.last&&<Text size="xs" c={config.last.status==="SENT"?"teal":"orange"}>Último envio: {config.last.day.split("-").reverse().join("/")} · {config.last.status==="SENT"?"entrega confirmada":config.last.lastError||"processando"}</Text>}</Stack></Paper>;
 })}<Text size="xs" c="dimmed">Alterações salvas depois das 13h entram no próximo dia útil de envio. Nenhuma mensagem é enviada ao abrir a prévia.</Text></Stack></Paper>;
}
