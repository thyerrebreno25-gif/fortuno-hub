/* eslint-disable @next/next/no-img-element -- ImageResponse renders this embedded asset on the server. */
import React,{type CSSProperties,type ReactNode} from "react";
import {reportWordmark} from "@/modules/meetings/report-brand";
import {executiveReportData,executiveTotals} from "./executive-report-model";
import {reportSquad,SHARED_REPORT_SQUAD} from "./report-squads";
import {reportDuration,type OperatorDayReport,type ReportKind} from "./operator-report-model";

export const operatorImageName=(day:string,kind:ReportKind="GENERAL")=>`Fortuno-${kind==="SERVICE"?"Atendimento":"Operacao"}-Squads-${day}.png`;
const colors={ink:'#142e4d',muted:'#668099',blue:'#268bd9',teal:'#0e9c80',orange:'#c48325',red:'#cb625f'};
const minutes=(value:number|null)=>value===null?'—':value<60?`${Math.round(value)} min`:`${Math.floor(value/60)}h ${Math.round(value%60)}min`;
const flatten=(children:ReactNode):ReactNode[]=>React.Children.toArray(children).flatMap(child=>React.isValidElement<{children?:ReactNode}>(child)&&child.type===React.Fragment?flatten(child.props.children):[child]);
const box=(children:ReactNode,style:CSSProperties={})=><div style={{display:'flex',...style}}>{flatten(children)}</div>;

export async function createOperatorReportImage(report:OperatorDayReport):Promise<Uint8Array>{
  const data=executiveReportData(report),all=executiveTotals(data),service=report.kind==='SERVICE';
  const teams=[...new Set(data.people.map(person=>reportSquad(person.squad)))];
  if(!teams.length)teams.push(SHARED_REPORT_SQUAD);
  // Team names are canonical; an unknown or mixed portfolio remains separate.
  teams.sort((a,b)=>a===SHARED_REPORT_SQUAD?1:b===SHARED_REPORT_SQUAD?-1:a.localeCompare(b,'pt-BR'));
  const cards=teams.map(team=>({team,metrics:executiveTotals(data,null,team)})).filter(({team,metrics:m})=>teams.length===1||team!==SHARED_REPORT_SQUAD||[m.tasks,m.daily,m.seconds,m.left,m.pendingTasks,m.pendingDaily,m.messages,m.resolved,m.open,m.overdue,m.longOpen,m.timers,m.planned].some(value=>(value??0)>0));
  const height=600+Math.ceil(cards.length/2)*(service?360:584);
  const metric=(value:string|number,label:string,color=colors.ink)=>box(<><div style={{display:'flex',fontSize:35,fontWeight:700,color}}>{value}</div><div style={{display:'flex',fontSize:17,color:colors.muted,marginTop:6}}>{label}</div></>,{flexDirection:'column',width:'25%',paddingRight:12});
  const totalMetric=(value:string|number,label:string)=>box(<><div style={{display:'flex',fontSize:46,fontWeight:700,color:colors.ink}}>{value}</div><div style={{display:'flex',fontSize:19,color:colors.muted,marginTop:5}}>{label}</div></>,{flexDirection:'column',width:'25%'});
  const scene=box(<>
    {box(<><img src={reportWordmark} width={250} height={49} alt="Fortuno"/>{box(<><div style={{display:'flex',fontSize:17,color:'#bcd5e9',letterSpacing:3}}>DIRETORIA · RESUMO POR SQUAD</div><div style={{display:'flex',fontSize:38,fontWeight:700,marginTop:12}}>{service?'Atendimento em foco':'A operação, em uma visão'}</div></>,{flexDirection:'column',marginLeft:40,flex:1})}<div style={{display:'flex',fontSize:24}}>{report.day.split('-').reverse().join('/')}</div></>,{background:'#102e50',color:'white',padding:'40px 48px',alignItems:'center',height:160})}
    {box(<>{totalMetric(service?(report.available.whatsapp?all.messages:'—'):(report.available.operations?all.tasks:'—'),service?'Mensagens no dia':'Atividades concluídas')}{totalMetric(service?(report.available.whatsapp?all.resolved:'—'):(all.planned===null?'—':all.left),service?'Finalizações no dia':'Pendentes no fechamento')}{totalMetric(report.available.whatsapp?all.open:'—','Chamados em aberto')}{totalMetric(data.service?.queue??'—','Na fila de atendimento')}</>,{margin:'30px 48px',padding:'22px 0',borderBottom:'1px solid #dce5ef'})}
    {box(cards.map(({team,metrics:m},index)=>box(<>
      {box(<><div style={{display:'flex',fontSize:27,fontWeight:700,color:colors.ink,maxWidth:540}}>{team}</div><div style={{display:'flex',fontSize:17,color:colors.muted,marginTop:8}}>{`${m.people.length} ${m.people.length===1?'colaborador':'colaboradores'} · ${service?'atendimento na geração':'resultado do dia e posição na geração'}`}</div></>,{flexDirection:'column',marginBottom:25})}
      {!service&&box(<>{metric(report.available.operations?m.tasks:'—','Atividades entregues',colors.teal)}{metric(m.planned!==null?m.left:'—','Pendentes do dia',colors.orange)}{metric(report.available.daily?m.daily:'—','Daily entregues',colors.blue)}{metric(report.available.operations?reportDuration(m.seconds):'—','Tempo confirmado')}</>,{marginBottom:26})}
      {box(<>{metric(report.available.whatsapp?m.messages:'—','Mensagens enviadas')}{metric(report.available.whatsapp?m.resolved:'—','Finalizações',colors.teal)}{metric(report.available.whatsapp?m.open:'—','Chamados abertos',colors.blue)}{metric(report.available.whatsapp?minutes(m.response):'—','Resposta média')}</>,{marginBottom:26})}
      {!service&&box(<><div style={{display:'flex',height:9,width:`${Math.min(100,m.rate??0)}%`,background:colors.teal,borderRadius:9}}/></>,{height:9,background:'#e6eef4',borderRadius:9,marginBottom:12})}
      {!service&&<div style={{display:'flex',fontSize:17,color:colors.muted}}>{m.rate===null?'Programação sem histórico suficiente para percentual':`${m.rate}% da programação entregue · ${m.planned} previstas`}</div>}
      {box(<><div style={{display:'flex'}}>{service?`${m.longOpen} chamados há mais de 8h`:`${m.pendingTasks+m.pendingDaily} pendências atuais`}</div><div style={{display:'flex'}}>{report.available.whatsapp?`${m.overdue} ${m.overdue===1?'espera':'esperas'} acima de 30 min`:'Atendimento indisponível'}</div></>,{justifyContent:'space-between',fontSize:17,color:colors.orange,marginTop:20,paddingTop:15,borderTop:'1px solid #e7edf3'})}
      {!service&&<div style={{display:'flex',fontSize:17,color:colors.red,marginTop:14}}>{`${m.blocked} com impedimento · ${m.longOpen} ${m.longOpen===1?"chamado":"chamados"} há mais de 8h`}</div>}
    </>,{flexDirection:'column',width:cards.length===1?1504:740,height:service?336:560,padding:28,background:'white',border:'1px solid #dce5ef',borderTop:`5px solid ${index%2?colors.blue:colors.teal}`,borderRadius:18})),{margin:'0 48px',gap:24,flexWrap:'wrap'})}
    {box(<><div style={{display:'flex',fontSize:22,fontWeight:700,color:colors.ink}}>{`Fila: média ${minutes(data.service?.queueMean??null)} · maior espera ${minutes(data.service?.queueMax??null)} · Satisfação: ${data.service?.satisfaction==null?'—':data.service.satisfaction.toFixed(1)+'/5'} (30 dias)`}</div><div style={{display:'flex',fontSize:19,color:colors.muted,marginTop:10}}>Atividades: data de referência · Chamados e pendências atuais: posição na geração. Squads: cadastro na geração.</div><div style={{display:'flex',fontSize:20,color:colors.blue,marginTop:14}}>Abra o dashboard da mensagem para explorar por squad e por pessoa.</div></>,{flexDirection:'column',margin:'26px 48px 0',paddingTop:20,borderTop:'1px solid #dce5ef'})}
    <div style={{display:'flex',fontSize:15,color:colors.muted,margin:'20px 48px'}}>FORTUNO · Gerado em {new Date(report.generatedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} · Horário de Brasília</div>
  </>,{width:1600,height,flexDirection:'column',background:'#f2f6fa',fontFamily:'sans-serif'});
  const {ImageResponse}=await import('next/og');
  const response=new ImageResponse(scene,{width:1600,height});
  return new Uint8Array(await response.arrayBuffer());
}
