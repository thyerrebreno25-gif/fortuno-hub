"use client";
import {useEffect,useRef,useState} from "react";
import {createClient} from "@/lib/supabase/client";
export function useWhatsAppRealtime(topic:string|undefined,onChange:()=>void){
 const callback=useRef(onChange);useEffect(()=>{callback.current=onChange;},[onChange]);
 const [live,setLive]=useState(false);
 useEffect(()=>{
  if(!topic)return;
  const supabase=createClient();let disposed=false,timer:ReturnType<typeof setTimeout>|undefined;
  const channel=supabase.channel(topic,{config:{private:false}}).on("broadcast",{event:"changed"},()=>{
   if(timer)return;timer=setTimeout(()=>{timer=undefined;if(!disposed)callback.current();},80);
  });
  channel.subscribe(status=>{if(!disposed){setLive(status==="SUBSCRIBED");if(status==="SUBSCRIBED")callback.current();}});
  return()=>{disposed=true;if(timer)clearTimeout(timer);void supabase.removeChannel(channel);};
 },[topic]);
 return live;
}
