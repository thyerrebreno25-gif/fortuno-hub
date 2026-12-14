"use client";
import {useRef,useState} from "react";
import {Alert,Button,Group,Modal,Select,Stack,Text} from "@mantine/core";
import {IconSparkles} from "@tabler/icons-react";
import type {ReviewSegment} from "./text-review-model";
export type WritingCapture={snapshot:string;segments:ReviewSegment[]};
export function WritingButton({channel,disabled,capture,onApply}:{channel:"WHATSAPP"|"EMAIL";disabled?:boolean;capture:()=>WritingCapture;onApply:(source:WritingCapture,segments:ReviewSegment[])=>void}){
 const [opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[mode,setMode]=useState<string|null>("CORRECT"),[result,setResult]=useState<{segments:ReviewSegment[];note:string}|null>(null);
 const source=useRef<WritingCapture|null>(null);
 function open(){source.current=capture();setResult(null);setError("");setOpened(true);}
 async function review(){
  const current=capture();source.current=current;setBusy(true);setError("");setResult(null);
  try{const response=await fetch("/api/ai/writing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({channel,mode,segments:current.segments})});const body=await response.json();if(!response.ok)throw Error(body.error||"Não foi possível revisar.");setResult(body);}
  catch(cause){setError(cause instanceof Error?cause.message:"Falha na revisão.");}finally{setBusy(false);}
 }
 function apply(){try{if(!source.current||!result)return;if(capture().snapshot!==source.current.snapshot)throw Error("O rascunho mudou. Clique em Revisar novamente antes de aplicar.");onApply(source.current,result.segments);setOpened(false);}catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível aplicar.");}}
 return <><Button size="compact-xs" variant="subtle" leftSection={<IconSparkles size={14}/>} disabled={disabled} onClick={open}>Revisar com IA</Button><Modal opened={opened} onClose={()=>!busy&&setOpened(false)} title="Sugestão de escrita" centered size="lg"><Stack>
 <Text size="sm" c="dimmed">A sugestão só substitui seu texto quando você clicar em Aplicar. Anexos e assinatura não são alterados.</Text>
 <Select label="Tipo de revisão" value={mode} onChange={setMode} disabled={busy} data={[{value:"CORRECT",label:"Corrigir escrita e pontuação"},{value:"CLEAR",label:"Melhorar clareza"},{value:"FORMAL",label:"Sugerir texto cordial e profissional"}]}/>
 {error&&<Alert color="orange">{error}</Alert>}
 {result&&<><Text size="sm" style={{whiteSpace:"pre-wrap",maxHeight:320,overflowY:"auto",overflowWrap:"anywhere"}}>{result.segments.map(s=>s.text).join("\n")}</Text><Text size="xs" c="dimmed">{result.note}</Text></>}
 <Group justify="space-between"><Button variant="default" disabled={busy} onClick={()=>setOpened(false)}>Cancelar</Button><Group><Button variant={result?"light":"filled"} loading={busy} onClick={()=>void review()}>{result?"Revisar novamente":"Revisar texto"}</Button>{result&&<Button disabled={busy||disabled} onClick={apply}>Aplicar sugestão</Button>}</Group></Group>
 </Stack></Modal></>;
}
