"use client";
import {useEffect,useRef,useState} from "react";
import {Button,Group,Loader,Text} from "@mantine/core";
import {IconSparkles} from "@tabler/icons-react";
import {WritingButton,type WritingCapture} from "./writing-button";
import {automaticWritingEligible,AUTOMATIC_WRITING_INTERVAL,AUTOMATIC_WRITING_PAUSE} from "./automatic-writing-model";
import type {ReviewSegment} from "./text-review-model";
type Suggestion={source:WritingCapture;segments:ReviewSegment[];note:string};
export function AutomaticWritingReview({channel,revision,disabled,capture,onApply}:{channel:"WHATSAPP"|"EMAIL";revision:string|number;disabled?:boolean;capture:()=>WritingCapture;onApply:(source:WritingCapture,segments:ReviewSegment[])=>void}){
 const api=useRef({capture,onApply});useEffect(()=>{api.current={capture,onApply};},[capture,onApply]);
 const [result,setResult]=useState<Suggestion|null>(null),[activity,setActivity]=useState({snapshot:"",busy:false,error:""}),[discarded,setDiscarded]=useState(""),[wake,setWake]=useState(0);
 const lastCall=useRef(0),attempted=useRef(new Set<string>()),cache=useRef(new Map<string,Suggestion>()),applied=useRef(new Set<string>());
 const current=capture(),snapshot=current.snapshot;
 useEffect(()=>{const resume=()=>{if(!document.hidden)setWake(v=>v+1);};window.addEventListener("focus",resume);document.addEventListener("visibilitychange",resume);return()=>{window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);};},[]);
 useEffect(()=>{
  if(disabled||!automaticWritingEligible(api.current.capture().segments)||applied.current.has(JSON.stringify(api.current.capture().segments)))return;
  const source=api.current.capture();
  if(cache.current.has(source.snapshot)){let active=true;queueMicrotask(()=>{if(active)setResult(cache.current.get(source.snapshot)!);});return()=>{active=false;};}
  if(attempted.current.has(source.snapshot))return;
  const controller=new AbortController();let active=true;
  const wait=Math.max(AUTOMATIC_WRITING_PAUSE,lastCall.current+AUTOMATIC_WRITING_INTERVAL-Date.now());
  const timer=setTimeout(async()=>{
   if(document.hidden||!document.hasFocus()||api.current.capture().snapshot!==source.snapshot)return;
   attempted.current.add(source.snapshot);if(attempted.current.size>30)attempted.current.delete(attempted.current.values().next().value!);
   lastCall.current=Date.now();setActivity({snapshot:source.snapshot,busy:true,error:""});
   try{
    const response=await fetch("/api/ai/writing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({channel,mode:"CORRECT",automatic:true,segments:source.segments}),signal:controller.signal});
    const body=await response.json();if(!response.ok)throw Error(body.error||"Revisão automática indisponível.");
    if(!active)return;
    const suggestion={source,segments:body.segments,note:body.note};cache.current.set(source.snapshot,suggestion);if(cache.current.size>10)cache.current.delete(cache.current.keys().next().value!);
    setResult(suggestion);
   }catch(cause){if(active&&!(cause instanceof Error&&cause.name==="AbortError"))setActivity({snapshot:source.snapshot,busy:false,error:cause instanceof Error?cause.message:"Revisão automática indisponível."});}
   finally{if(active)setActivity(value=>({...value,busy:false}));}
  },wait);
  return()=>{active=false;controller.abort();clearTimeout(timer);};
 },[channel,disabled,revision,snapshot,wake]);
 const busy=!disabled&&activity.snapshot===snapshot&&activity.busy,error=activity.snapshot===snapshot?activity.error:"";
 const visible=!disabled&&result?.source.snapshot===snapshot&&discarded!==snapshot?result:null;
 const changed=visible&&visible.segments.some((s,i)=>s.text!==visible.source.segments[i]?.text);
 function apply(){if(!visible)return;try{if(api.current.capture().snapshot!==visible.source.snapshot)return;applied.current.add(JSON.stringify(visible.segments));if(applied.current.size>30)applied.current.delete(applied.current.values().next().value!);api.current.onApply(visible.source,visible.segments);setResult(null);}catch(cause){setActivity({snapshot,busy:false,error:cause instanceof Error?cause.message:"Revise novamente."});}}
 return <div style={{gridColumn:"1 / -1",minWidth:0}} aria-live="polite"><Group gap={6} justify="space-between" wrap="nowrap"><Group gap={5} wrap="nowrap">{busy?<Loader size={11}/>:<IconSparkles size={13}/>}<Text size="xs" c="dimmed">{busy?"IA revisando escrita…":error?"Revisão automática indisponível · use a revisão manual":visible&&!changed?"Escrita revisada pela IA":"Revisão automática com IA"}</Text></Group><WritingButton channel={channel} disabled={disabled} capture={capture} onApply={onApply}/></Group>{changed&&<div style={{padding:"8px 10px",marginTop:5,border:"1px solid var(--fortuno-line)",borderRadius:8,background:"var(--fortuno-surface-soft)"}}><Text size="xs" c="dimmed" mb={3}>Sugestão da IA</Text><Text size="sm" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:120,overflowY:"auto"}}>{visible.segments.map(s=>s.text).join("\n")}</Text><Group gap={6} mt={5}><Button size="compact-xs" variant="light" onClick={apply}>Aplicar sugestão</Button><Button size="compact-xs" variant="subtle" color="gray" onClick={()=>{setDiscarded(snapshot);setResult(null);}}>Manter meu texto</Button></Group></div>}</div>;
}
