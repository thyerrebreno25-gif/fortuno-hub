"use client";
import {useEffect,useRef,useState} from "react";
import {Button,Group,Modal,ScrollArea,Stack,Text,useComputedColorScheme} from "@mantine/core";
import Link from "next/link";
import Image from "next/image";
import type {Route} from "next";
import {sessionDay} from "@/modules/session/daily-policy";
import {ReleaseList} from "./release-list";
import {RELEASE_ACK_PREFIX,releaseReceiptKey,readLocalReleaseReceipt,markLocalReleaseReceipt,acknowledgeRelease} from "./receipt-client";
import {PersonalSummaryCard} from "./personal-summary-card";
import type {PersonalDailySummary} from "./personal-summary";
import type {Release} from "./model";
import styles from "./daily-release-dialog.module.css";
type Digest={personal?:PersonalDailySummary|null;day:string;scope:string;from:string;to:string;acknowledged:boolean;releases:Release[]};
export function DailyReleaseDialog({enabled}:{enabled:boolean}){
 const [digest,setDigest]=useState<Digest|null>(null);
 const dismissed=useRef(new Set<string>());
 useEffect(()=>{
  if(!enabled)return;const controller=new AbortController();let checkedDay="",loading=false,lastCheck=0;
  async function check(force=false){
   if(loading||(!force&&checkedDay===sessionDay())||force&&Date.now()-lastCheck<60000||document.visibilityState!=="visible")return;
   loading=true;lastCheck=Date.now();
   try{
    const response=await fetch("/api/releases",{cache:"no-store",signal:controller.signal});if(!response.ok)return;
    const data=await response.json() as Digest;if(controller.signal.aborted)return;checkedDay=data.day;
    const local=readLocalReleaseReceipt(data.scope,data.day),key=releaseReceiptKey(data.scope,data.day);
    setDigest(data.acknowledged||local||dismissed.current.has(key)?null:data);
    if(!data.acknowledged&&(local||dismissed.current.has(key))&&await acknowledgeRelease(data.day))markLocalReleaseReceipt(data.scope,data.day,"acknowledged");
   }catch{/* Retry on the next visible visit. */}finally{loading=false;}
  }
  void check();const visible=()=>void check(true),storage=(event:StorageEvent)=>{if(event.key?.startsWith(RELEASE_ACK_PREFIX)&&event.newValue)setDigest(current=>current&&releaseReceiptKey(current.scope,current.day)===event.key?null:current);};
  const interval=setInterval(()=>void check(),60000);document.addEventListener("visibilitychange",visible);window.addEventListener("focus",visible);window.addEventListener("storage",storage);
  return()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",visible);window.removeEventListener("focus",visible);window.removeEventListener("storage",storage);};
 },[enabled]);
 function close(){
  if(!digest)return;const receipt=digest;
  dismissed.current.add(releaseReceiptKey(receipt.scope,receipt.day));markLocalReleaseReceipt(receipt.scope,receipt.day,"pending");
  // Removing the Modal restores the same route, scroll position and underlying controls immediately.
  setDigest(null);
  void acknowledgeRelease(receipt.day).then(ok=>{if(ok)markLocalReleaseReceipt(receipt.scope,receipt.day,"acknowledged");});
 }
 return <ReleaseDialogView digest={enabled?digest:null} onClose={close}/>;
}

export function ReleaseDialogView({digest,onClose}:{digest:Digest|null;onClose:()=>void}){
 const scheme=useComputedColorScheme("light");
 const date=digest?new Date(digest.day+"T12:00:00Z").toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"long"}):"";
 return <Modal opened={Boolean(digest)} onClose={()=>{}} withCloseButton={false} closeOnClickOutside={false} closeOnEscape={false} centered size={760} radius={16} padding={0} zIndex={510} classNames={{header:styles.header,title:styles.title,body:styles.body}} title={<Stack gap={16}><Group justify="space-between" wrap="nowrap"><Group gap={12} wrap="nowrap"><Image src={scheme==="dark"?"/brand/fortuno-icon-gold.png":"/brand/fortuno-icon-blue.png"} alt="Fortuno" width={43} height={30} className={styles.brand}/><div><Text size="xs" fw={700} style={{letterSpacing:1.5}}>FORTUNO HUB</Text><Text size="xs" c="dimmed">Seu resumo e as novidades da plataforma</Text></div></Group><Text size="xs" c="dimmed" ta="right">{date}<br/>Primeiro acesso do dia</Text></Group></Stack>}>
  {digest&&<ScrollArea.Autosize mah="65dvh" type="auto" offsetScrollbars><div className={styles.content}><PersonalSummaryCard summary={digest.personal}/><div><Text component="div" className={styles.heading}>Novidades do Fortuno Hub</Text><Text size="sm" c="dimmed" mt={8}>Correções, melhorias e implantações desde ontem até seu primeiro acesso de hoje.</Text></div><ReleaseList releases={digest.releases}/></div></ScrollArea.Autosize>}
  <Group className={styles.footer} justify="space-between"><Button component={Link} href={"/atualizacoes" as Route} variant="subtle" target="_blank" rel="noopener noreferrer" size="xs" px={0}>Ver histórico completo</Button><Button onClick={onClose} px={24}>FECHAR</Button></Group>
 </Modal>;
}
