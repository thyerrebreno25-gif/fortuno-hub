
/* eslint-disable @next/next/no-img-element -- ImageResponse renders the embedded brand asset. */
import React,{type CSSProperties,type ReactNode} from "react";
import {reportWordmark} from "@/modules/meetings/report-brand";
import {executiveReportData,executiveTotals} from "./executive-report-model";
import {middayProgress} from "./midday-goal";
import {teamReportSnapshot,type ReportTeam} from "./team-report-model";
import type {OperatorDayReport} from "./operator-report-model";
const c={ink:"#142e4d",muted:"#668099",teal:"#0e9c80",amber:"#b7781b",red:"#c85554",blue:"#268bd9"};
const box=(children:ReactNode,style:CSSProperties={})=><div style={{display:"flex",...style}}>{children}</div>;
const duration=(n:number|null)=>n===null?"—":n<60?`${Math.round(n)} min`:`${Math.floor(n/60)}h ${Math.round(n%60)}min`;
export async function createTeamReportImage(report:OperatorDayReport,team:ReportTeam){
 const snapshot=teamReportSnapshot(report,team),data=executiveReportData(snapshot),m=executiveTotals(data);
 const goal=(people:typeof data.people)=>middayProgress(people.map(p=>p.midday),report.generatedAt,report.middayCutoffAt),g=goal(m.people);
 const email=Boolean(snapshot.available.email),height=850+m.people.length*54+(email?96:0);
 const stat=(value:string|number,label:string,color=c.ink)=>box([<div key="v" style={{display:"flex",fontSize:38,fontWeight:700,color}}>{value}</div>,<div key="l" style={{display:"flex",fontSize:18,color:c.muted,marginTop:9}}>{label}</div>],{flexDirection:"column",width:"25%"});
 const shown=(v:number|null,available=true)=>available?v??"—":"—";
 const scene=box([
  box([<img key="logo" src={reportWordmark} width={210} height={42} alt="Fortuno"/>,box([<span key="t">RESUMO DO TIME · 13H</span>,<span key="d" style={{marginTop:7,color:"#d4e3ee"}}>{report.day.split("-").reverse().join("/")}</span>],{flexDirection:"column",alignItems:"flex-end",fontSize:19})],{justifyContent:"space-between",alignItems:"center",background:"#102e50",color:"white",height:112,padding:"26px 36px"}),
  box([
   <div key="title" style={{display:"flex",fontSize:32,fontWeight:700,color:c.ink}}>{team}</div>,
   <div key="sub" style={{display:"flex",fontSize:18,color:c.muted,marginTop:8}}>{m.people.length} colaboradores · atividades e atendimento do dia</div>,
   box([<span key="p">{g.label} até as 13h</span>,<span key="goal">{g.alert?"! ALERTA · abaixo de 50%":g.percent===null?g.label:g.evaluated?"Meta de 50% atingida":"Meta de 50% · parcial"}</span>],{justifyContent:"space-between",fontSize:21,fontWeight:700,color:g.alert?c.red:c.teal,marginTop:28}),
   box(<div style={{display:"flex",height:9,width:`${Math.min(100,g.percent||0)}%`,borderRadius:9,background:g.alert?c.red:c.teal}}/>,{height:9,borderRadius:9,background:"#e6eef4",marginTop:12,marginBottom:32}),
   box([stat(shown(m.tasks,snapshot.available.operations),"Realizadas",c.teal),stat(shown(m.dueToday,snapshot.available.operations),"Pendentes hoje",c.amber),stat(shown(m.overdueTasks,snapshot.available.operations),"Atrasadas",c.red),stat(shown(m.daily,snapshot.available.daily),"Daily realizadas")],{marginBottom:30}),
   box([stat(shown(m.messages,snapshot.available.whatsapp),"Mensagens enviadas"),stat(shown(m.resolved,snapshot.available.whatsapp),"Finalizações"),stat(shown(m.open,snapshot.available.whatsapp),"Chamados abertos"),stat(snapshot.available.whatsapp?duration(m.response):"—","Resposta média")],{marginBottom:30}),
   box([<span key="n" style={{width:"38%"}}>Por colaborador</span>,<span key="p" style={{width:"16%"}}>Para hoje</span>,<span key="a" style={{width:"15%"}}>Atrasadas</span>,<span key="r" style={{width:"15%"}}>Realizadas</span>,<span key="g" style={{width:"16%"}}>Até 13h</span>],{fontSize:18,color:c.muted,padding:"13px 0",borderTop:"1px solid #dce5ef",borderBottom:"1px solid #dce5ef"}),
   ...m.people.slice().sort((a,b)=>(b.overdueTasks||0)-(a.overdueTasks||0)||a.name.localeCompare(b.name,"pt-BR")).map(person=>{
    const p=goal([person]);return box([<span key="n" style={{width:"38%",paddingRight:12,color:p.alert?c.red:c.ink}}>{p.alert?"! ":""}{person.name}</span>,<span key="d" style={{width:"16%",color:c.amber}}>{shown(person.dueToday,snapshot.available.operations)}</span>,<span key="a" style={{width:"15%",color:c.red}}>{shown(person.overdueTasks,snapshot.available.operations)}</span>,<span key="r" style={{width:"15%",color:c.teal}}>{shown(person.tasks,snapshot.available.operations)}</span>,<span key="g" style={{width:"16%",fontSize:p.percent===null?16:20,fontWeight:700,color:p.alert?c.red:c.teal}}>{p.label}</span>],{minHeight:54,alignItems:"center",fontSize:20,borderBottom:"1px solid #edf1f5"});
   }),
   box([<span key="w">{snapshot.available.whatsapp?`${m.overdue} esperas acima de 30 min`:"Atendimento indisponível"}</span>,<span key="o">{snapshot.available.whatsapp?`${m.longOpen} chamados há mais de 8h`:""}</span>],{justifyContent:"space-between",fontSize:18,color:c.amber,marginTop:24}),
   email&&box([<span key="t" style={{fontWeight:700}}>Tickets de e-mail · A receber e A pagar</span>,<span key="c" style={{marginTop:9}}>{snapshot.emailTickets!.received} recebidos · {snapshot.emailTickets!.resolved} resolvidos · {snapshot.emailTickets!.open} abertos</span>],{flexDirection:"column",fontSize:19,color:c.ink,marginTop:25,paddingTop:18,borderTop:"1px solid #dce5ef"})
  ],{flexDirection:"column",padding:32,background:"white",margin:"24px 24px 0",borderRadius:16,borderTop:`5px solid ${g.alert?c.red:c.teal}`}),
  box([report.scope==="Dados demonstrativos"&&<span key="preview" style={{fontWeight:700,color:c.blue,marginBottom:8}}>PRÉVIA · DADOS DEMONSTRATIVOS</span>,<span key="a">! Abaixo da meta de 50% · Sem atividades: sem alerta.</span>,<span key="b" style={{marginTop:8}}>Pendentes hoje: no prazo. Atrasadas: de dias anteriores.</span>,<span key="c" style={{marginTop:8}}>Gerado em {new Date(report.generatedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} · Brasília</span>],{flexDirection:"column",fontSize:17,color:c.muted,margin:"22px 48px"})
 ],{width:960,height,flexDirection:"column",background:"#f2f6fa",fontFamily:"sans-serif"});
 const {ImageResponse}=await import("next/og");
 return new Uint8Array(await new ImageResponse(scene,{width:960,height}).arrayBuffer());
}
