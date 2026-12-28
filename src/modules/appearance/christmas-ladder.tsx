'use client';
import {CHRISTMAS_THEME_ENABLED} from './policy';
import {useEffect,useRef} from 'react';
/** A passive, frame-limited scroll decoration. It never changes React state or intercepts input. */
export function ChristmasLadder(){
 const ladder=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!CHRISTMAS_THEME_ENABLED)return;
  const root=ladder.current,scroller=root?.parentElement?.querySelector<HTMLElement>('[data-sidebar-scroll]');
  if(!root||!scroller)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');let frame=0;
  const paint=()=>{frame=0;const range=scroller.scrollHeight-scroller.clientHeight,progress=range>0?Math.max(0,Math.min(1,scroller.scrollTop/range)):0;root.style.setProperty('--santa-position',reduced.matches?'50%':(100-progress*100)+'%');};
  const update=()=>{if(!frame)frame=requestAnimationFrame(paint);};
  scroller.addEventListener('scroll',update,{passive:true});reduced.addEventListener('change',update);
  const resize=new ResizeObserver(update);resize.observe(scroller);update();
  return()=>{scroller.removeEventListener('scroll',update);reduced.removeEventListener('change',update);resize.disconnect();cancelAnimationFrame(frame);};
 },[]);
 if(!CHRISTMAS_THEME_ENABLED)return null;
 return <div className="fortuno-sidebar-festive" ref={ladder} aria-hidden="true"><div className="fortuno-sidebar-ladder"/><div className="fortuno-santa-path"><div className="fortuno-santa-climbing"><svg viewBox="0 0 60 92"><path d="M18 22Q-4 30 8 56l16 1 9-29Z" fill="#bc9b62"/><path d="m25 57-5 10-9 1v10h16l8-17m-1-4 5 13v12h10V65L39 53" fill="#b94747"/><path d="M9 73h18v9H8q-6-5 1-9m31 7h14v9H39Z" fill="#29382e"/><path d="M24 30q-6 4-6 16v15h26V43q0-12-12-13" fill="#bc4546"/><path d="M19 50h25v6H19" fill="#f6efdd"/><path d="m23 36-8-6 1-17m23 28 10-7V22" stroke="#bc4546" strokeWidth="9" fill="none" strokeLinecap="round"/><path d="M16 13V9m33 13v-4" stroke="#f1d0ae" strokeWidth="7" strokeLinecap="round"/><ellipse cx="31" cy="25" rx="12" ry="14" fill="#eac09e"/><path d="M23 24q-3 18 10 19 12-6 9-19l-9 9Z" fill="#fff4df"/><circle cx="36" cy="23" r="1.5" fill="#29382e"/><path d="M20 16Q20-1 36 3q12 0 12 12l-8-1-5-5-2 8" fill="#bc4546"/><path d="M20 14h20v7H20Z" fill="#fff4df"/><circle cx="48" cy="16" r="5" fill="#fff4df"/></svg></div></div></div>;
}
