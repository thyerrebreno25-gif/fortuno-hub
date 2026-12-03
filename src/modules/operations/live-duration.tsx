"use client";
import {useEffect,useState} from "react";
import {Text} from "@mantine/core";
import {timerDuration} from "./timer-client";
/** Only the clock rerenders every second, leaving the task list and checklist idle. */
export function OperationLiveDuration({entries}:{entries:Array<{seconds:number;startedAt:string;endedAt:string|null}>}){
 const [now,setNow]=useState(Date.now);
 const running=entries.some(entry=>!entry.endedAt);
 useEffect(()=>{if(!running)return;const tick=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(tick);},[running]);
 const seconds=entries.reduce((sum,entry)=>sum+Number(entry.seconds||0)+(entry.endedAt?0:Math.max(0,Math.floor((now-Date.parse(entry.startedAt))/1000))),0);
 return <Text ff="monospace" fz={28}>{timerDuration(seconds)}</Text>;
}
