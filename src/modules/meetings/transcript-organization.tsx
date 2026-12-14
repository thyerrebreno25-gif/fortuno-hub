"use client";
import {useState} from "react";
import {Alert,Button,Stack,Text} from "@mantine/core";
import {IconSparkles} from "@tabler/icons-react";
import {FormattedMeetingText} from "./formatted-text";
import type {ReportSummary} from "./report-model";
function render(summary:ReportSummary){
 return [summary.summary,...summary.topics.map(t=>"## "+t.title+"\n"+t.points.map(p=>"- "+p).join("\n")),summary.decisions.length?"## Decisões\n"+summary.decisions.map(p=>"- "+p).join("\n"):"",summary.pending.length?"## Pendências\n"+summary.pending.map(p=>"- "+p).join("\n"):"",summary.nextSteps.length?"## Próximos passos\n"+summary.nextSteps.map(p=>"- "+p).join("\n"):""].filter(Boolean).join("\n\n");
}
export function TranscriptOrganization({meetingId,recordingId,source,available}:{meetingId:string;recordingId:string;source:"FATHOM"|"MANUAL";available:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<ReportSummary|null>(null),[cached,setCached]=useState(false);
 async function organize(){setBusy(true);setError("");try{const response=await fetch("/api/meetings/transcript-organization",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({meetingId,recordingId,source})});const body=await response.json();if(!response.ok)throw Error(body.error||"Não foi possível organizar.");setResult(body.result);setCached(body.cached);}catch(cause){setError(cause instanceof Error?cause.message:"Falha na organização.");}finally{setBusy(false);}}
 return <Stack gap="sm"><Button size="xs" variant="light" w="fit-content" leftSection={<IconSparkles size={15}/>} loading={busy} disabled={!available} onClick={()=>void organize()}>{result?"Ver organização salva":"Organizar transcrição com IA"}</Button>{error&&<Alert color="orange">{error}</Alert>}{result&&<><FormattedMeetingText text={render(result)}/><Text size="xs" c="dimmed">{cached?"Organização já salva; sem nova geração. ":""}Revise a síntese com a transcrição original. As tarefas e seus responsáveis só são criados no checklist.</Text></>}</Stack>;
}
