"use client";
import {useEffect,useRef,useState} from "react";
import {Button,Group,Loader,Text} from "@mantine/core";
import {IconSparkles} from "@tabler/icons-react";
import {WritingButton,type WritingCapture} from "./writing-button";
import {automaticWritingEligible,AUTOMATIC_WRITING_INTERVAL,AUTOMATIC_WRITING_PAUSE} from "./automatic-writing-model";
import {writingCompletion,type ReviewSegment} from "./text-review-model";
type Suggestion={source:WritingCapture;segments:ReviewSegment[];completion:string};
export function AutomaticWritingReview({channel,revision,disabled,capture,onApply}:{channel:"WHATSAPP"|"EMAIL";revision:string|number;disabled?:boolean;capture:()=>WritingCapture;onApply:(source:WritingCapture,segments:ReviewSegment[])=>void}){
 const api=useRef({capture,onApply});useEffect(()=>{api.current={capture,onApply};},[capture,onApply]);
 const [activity,setActivity]=useState({snapshot:"",busy:false,error:""}),[wake,setWake]=useState(0),[composing,setComposing]=useState(false);
 const [suggestion,setSuggestion]=useState<{snapshot:string;text:string}|null>(null),[undo,setUndo]=useState<{source:WritingCapture;original:ReviewSegment[]}|null>(null);
 const pending=useRef<{segments:ReviewSegment[];original:ReviewSegment[];completion:string}|null>(null);
 const lastCall=useRef(0),attempted=useRef(new Set<string>()),cache=useRef(new Map<string,Suggestion>()),applied=useRef(new Set<string>());
 const current=capture(),snapshot=current.snapshot;
 useEffect(()=>{const change=pending.current;if(!change||JSON.stringify(current.segments)!==JSON.stringify(change.segments))return;pending.current=null;queueMicrotask(()=>{setUndo({source:current,original:change.original});setSuggestion(change.completion?{snapshot:current.snapshot,text:change.completion}:null);});},[snapshot,current]);
 useEffect(()=>{const resume=()=>{if(!document.hidden)setWake(v=>v+1);},start=()=>setComposing(true),end=()=>setComposing(false);window.addEventListener("focus",resume);document.addEventListener("visibilitychange",resume);document.addEventListener("compositionstart",start);document.addEventListener("compositionend",end);return()=>{window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);document.removeEventListener("compositionstart",start);document.removeEventListener("compositionend",end);};},[]);
 useEffect(()=>{
  const source=api.current.capture();
  if(disabled||composing||!automaticWritingEligible(source.segments)||applied.current.has(JSON.stringify(source.segments)))return;
  const controller=new AbortController();let active=true;
  const accept=(result:Suggestion)=>{
   if(!active||api.current.capture().snapshot!==source.snapshot)return;
   if(result.segments.length!==source.segments.length||result.segments.some((s,i)=>s.id!==source.segments[i].id))throw Error("A revisão não preservou a estrutura.");
   const changed=result.segments.some((s,i)=>s.text!==source.segments[i].text);
   if(changed){
    applied.current.add(JSON.stringify(result.segments));if(applied.current.size>30)applied.current.delete(applied.current.values().next().value!);
    pending.current={segments:result.segments,original:source.segments,completion:result.completion};
    api.current.onApply(source,result.segments);
   }else setSuggestion(result.completion?{snapshot:source.snapshot,text:result.completion}:null);
   setActivity({snapshot:api.current.capture().snapshot,busy:false,error:""});
  };
  const timer=setTimeout(async()=>{
   if(document.hidden||!document.hasFocus()||api.current.capture().snapshot!==source.snapshot)return;
   const known=cache.current.get(source.snapshot);if(known){accept(known);return;}
   if(attempted.current.has(source.snapshot))return;
   attempted.current.add(source.snapshot);if(attempted.current.size>30)attempted.current.delete(attempted.current.values().next().value!);
   lastCall.current=Date.now();setActivity({snapshot:source.snapshot,busy:true,error:""});
   try{
    const response=await fetch("/api/ai/writing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({channel,mode:"CORRECT",automatic:true,segments:source.segments}),signal:controller.signal});
    const body=await response.json();if(!response.ok)throw Error(body.error||"Revisão automática indisponível.");
    if(!active)return;
    const result={source,segments:body.segments as ReviewSegment[],completion:writingCompletion(body.completion)};cache.current.set(source.snapshot,result);if(cache.current.size>10)cache.current.delete(cache.current.keys().next().value!);
    accept(result);
   }catch(cause){if(active&&!(cause instanceof Error&&cause.name==="AbortError"))setActivity({snapshot:source.snapshot,busy:false,error:cause instanceof Error?cause.message:"Revisão automática indisponível."});}
   finally{if(active)setActivity(value=>({...value,busy:false}));}
  },Math.max(AUTOMATIC_WRITING_PAUSE,lastCall.current+AUTOMATIC_WRITING_INTERVAL-Date.now()));
  return()=>{active=false;controller.abort();clearTimeout(timer);};
 },[channel,disabled,revision,snapshot,wake,composing]);
 const busy=!disabled&&activity.snapshot===snapshot&&activity.busy,error=activity.snapshot===snapshot?activity.error:"";
 const completion=!disabled&&suggestion?.snapshot===snapshot?suggestion:null;
 const canUndo=!disabled&&undo?.source.snapshot===snapshot;
 function append(){if(!completion)return;const source=api.current.capture();if(source.snapshot!==completion.snapshot)return;const segments=source.segments.map((s,i)=>i===source.segments.length-1?{...s,text:s.text+(s.text.endsWith(" ")?"":" ")+completion.text}:s);api.current.onApply(source,segments);setSuggestion(null);}
 return <div style={{gridColumn:"1 / -1",minWidth:0}} aria-live="polite"><Group gap={6} justify="space-between" wrap="wrap"><Group gap={5}>{busy?<Loader size={11}/>:<IconSparkles size={13}/>}<Text size="xs" c="dimmed">{busy?"IA revisando…":error?"IA indisponível · rascunho preservado":"Correção automática com IA"}</Text>{canUndo&&<Button size="compact-xs" variant="subtle" onClick={()=>{if(undo&&api.current.capture().snapshot===undo.source.snapshot){applied.current.add(JSON.stringify(undo.original));api.current.onApply(undo.source,undo.original);setUndo(null);setSuggestion(null);}}}>Desfazer correção</Button>}</Group><WritingButton channel={channel} disabled={disabled} capture={capture} onApply={onApply}/></Group>{completion&&<Group gap={6} mt={3}><Text size="xs" c="dimmed" style={{fontStyle:"italic"}}>Sugestão: {completion.text}</Text><Button size="compact-xs" variant="subtle" onClick={append}>Completar</Button></Group>}</div>;
}
