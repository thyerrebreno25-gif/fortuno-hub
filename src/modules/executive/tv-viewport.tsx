"use client";
import {Children,createContext,useContext,useMemo,type ReactNode} from "react";
import styles from "./tv-viewport.module.css";

type Configuration={enabled:boolean;playing:boolean;scene:number};
export const TvPresentationContext=createContext<Configuration|null>(null);
export function TvScreen({children}:{children:ReactNode}){const config=useContext(TvPresentationContext);return config?<TvViewport {...config}>{children}</TvViewport>:<>{children}</>;}
/** Keep every section on screen. Long lists circulate inside their own panels. */
export function TvViewport({children,enabled,playing,scene}:{children:ReactNode;enabled:boolean;playing:boolean;scene:number}){
 const nodes=useMemo(()=>Children.toArray(children),[children]);
 if(!enabled)return <>{children}</>;
 return <div className={styles.viewport} data-tv-fit="true" data-scene={scene} data-blocks={nodes.length} data-playing={playing} aria-label="Visão completa da TV">{nodes.map((node,index)=><div key={index} className={styles.block}>{node}</div>)}</div>;
}
