'use client';
import {useEffect,useState,type CSSProperties} from 'react';
import {CampaignIllustration} from './illustration';
import {FortunoWordmark} from '@/components/fortuno-brand';
import {campaignsForDate,type LoginCampaign} from './calendar';
import styles from './campaign.module.css';
export function CampaignArtwork({campaign}:{campaign:LoginCampaign}){
 const palettes:Record<string,[string,string]>={JAN:['#152d3d','#274a55'],FEB:['#241f43','#433457'],MAR:['#302137','#654355'],APR:['#112d43','#235477'],MAY:['#292c27','#4c5141'],JUN:['#321f2d','#683542'],JUL:['#302f22','#5e5738'],AUG:['#302b24','#64543c'],SEP:['#26302c','#4c5c3b'],OCT:['#342335','#694359'],NOV:['#142e45','#295878'],DEC:['#34232b','#634049'],CHRISTMAS:['#0c231e','#234c38'],NEW_YEAR:['#17232f','#434d53']};
 const colors=palettes[campaign.id]||['#102a43','#244760'];
 const number=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'].indexOf(campaign.id)+1;
 return <section className={styles.artwork} style={{'--campaign-accent':campaign.color,'--campaign-ground':colors[0],'--campaign-light':colors[1]} as CSSProperties} aria-label={campaign.label}>
  <div className={styles.halo}/><div className={styles.texture} aria-hidden="true"/>
  <header className={styles.artHeader}><div className={styles.brand}><FortunoWordmark/></div><div className={styles.edition}><span>{campaign.festive?'CELEBRAR CONEXÕES':'CUIDADO & CONSCIÊNCIA'}</span><b>{number?String(number).padStart(2,'0'):'✦'}</b></div></header>
  <div className={styles.content}><div className={styles.label}><i/>{campaign.label}</div><h2>{campaign.title}</h2><p>{campaign.subtitle}</p></div>
  <div className={styles.illustration}><CampaignIllustration id={campaign.id}/></div>
  <footer className={styles.artFooter}><span>GESTÃO FINANCEIRA, FEITA POR PESSOAS.</span><span className={styles.footerStar}>✦</span></footer>
 </section>;
}

export function LoginCampaignCarousel({previewCampaigns}:{previewCampaigns?:LoginCampaign[]}){
 const [campaigns,setCampaigns]=useState<LoginCampaign[]>(previewCampaigns||campaignsForDate()),[index,setIndex]=useState(0),[paused,setPaused]=useState(false);
 useEffect(()=>{
  if(previewCampaigns)return;
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
  async function refresh(){
   let nextChange=Infinity;
   try{const response=await fetch('/api/login-campaigns',{signal:controller.signal});const body=response.ok?await response.json():null;if(controller.signal.aborted)return;setCampaigns([...(body?.items||[]),...campaignsForDate()]);if(body?.nextChangeAt)nextChange=+new Date(body.nextChangeAt);}catch{if(controller.signal.aborted)return;}
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
   const midnight=+new Date(today+'T00:00:00-03:00')+86400000;
   timer=setTimeout(()=>void refresh(),Math.max(60000,Math.min(nextChange,midnight)-Date.now()+1000));
  }
  void refresh();return()=>{controller.abort();clearTimeout(timer);};
 },[previewCampaigns]);
 useEffect(()=>{if(paused||campaigns.length<2||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const interval=setInterval(()=>setIndex(i=>(i+1)%campaigns.length),18000);return()=>clearInterval(interval);},[paused,campaigns.length]);
 return <div className={styles.carousel}><CampaignArtwork campaign={campaigns[index%campaigns.length]}/>{campaigns.length>1&&<div className={styles.controls}><button type="button" aria-label="Campanha anterior" onClick={()=>setIndex(i=>(i+campaigns.length-1)%campaigns.length)}>‹</button><span>{index%campaigns.length+1} / {campaigns.length}</span><button type="button" aria-label="Próxima campanha" onClick={()=>setIndex(i=>(i+1)%campaigns.length)}>›</button><button type="button" aria-pressed={paused} onClick={()=>setPaused(p=>!p)}>{paused?'Continuar':'Pausar'}</button></div>}</div>;
}
