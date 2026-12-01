"use client";
import {Children,createContext,useContext,useEffect,useMemo,useRef,type ReactNode} from "react";
import styles from "./tv-viewport.module.css";

type Configuration={enabled:boolean;playing:boolean;scene:number;onDuration:(seconds:number)=>void};
export const TvPresentationContext=createContext<Configuration|null>(null);
export function TvScreen({children}:{children:ReactNode}){const config=useContext(TvPresentationContext);return config?<TvViewport {...config}>{children}</TvViewport>:<>{children}</>;}
/** Keep every section on screen. Long lists circulate inside their own panels. */
export function TvViewport({children,enabled,playing,scene,onDuration}:{children:ReactNode;enabled:boolean;playing:boolean;scene:number;onDuration:(seconds:number)=>void}){
 const nodes=useMemo(()=>Children.toArray(children),[children]),root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!enabled)return;const element=root.current;if(!element)return;let previous=-1;
  const measure=()=>{
   const duration=Math.max(0,...Array.from(element.querySelectorAll<HTMLElement>('[data-loop-running="true"]')).map(loop=>parseFloat(loop.style.getPropertyValue('--loop-duration'))+4).filter(Number.isFinite));
   if(duration!==previous){previous=duration;onDuration(duration);}
  };
  const resize=new ResizeObserver(measure),mutations=new MutationObserver(measure);
  resize.observe(element);mutations.observe(element,{subtree:true,childList:true,attributes:true,attributeFilter:["style","data-loop-running"]});
  const timer=setTimeout(measure,0);return()=>{resize.disconnect();mutations.disconnect();clearTimeout(timer);};
 },[enabled,nodes,onDuration]);
 if(!enabled)return <>{children}</>;
 return <div ref={root} className={styles.viewport} data-tv-fit="true" data-scene={scene} data-blocks={nodes.length} data-playing={playing} aria-label="Visão completa da TV">{nodes.map((node,index)=><div key={index} className={styles.block}>{node}</div>)}</div>;
}
