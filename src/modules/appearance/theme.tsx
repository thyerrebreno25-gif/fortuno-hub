'use client';
import {createContext,useContext,useEffect,useSyncExternalStore,type ReactNode} from 'react';
import {ActionIcon,Menu,useMantineColorScheme} from '@mantine/core';
import {IconMoon,IconSun,IconChristmasTree,IconCheck} from '@tabler/icons-react';
export type HubAppearance='light'|'dark'|'christmas';
const key='fortuno-appearance',event='fortuno:appearance';
const Appearance=createContext<HubAppearance>('light');
function read():HubAppearance{try{const saved=localStorage.getItem(key);if(saved==='christmas'||saved==='dark'||saved==='light')return saved;return localStorage.getItem('fortuno-theme')==='dark'?'dark':'light';}catch{return 'light';}}
function subscribe(fn:()=>void){window.addEventListener('storage',fn);window.addEventListener(event,fn);return()=>{window.removeEventListener('storage',fn);window.removeEventListener(event,fn);};}
export function HubAppearanceProvider({children}:{children:ReactNode}){
 const appearance=useSyncExternalStore(subscribe,read,()=> 'light' as HubAppearance);
 const {setColorScheme}=useMantineColorScheme();
 useEffect(()=>{if(appearance!==read())return;document.documentElement.dataset.appearance=appearance;document.documentElement.dataset.theme=appearance==='light'?'light':'dark';setColorScheme(appearance==='light'?'light':'dark');},[appearance,setColorScheme]);
 return <Appearance.Provider value={appearance}>{appearance==='christmas'&&<div className="fortuno-christmas-lights" aria-hidden="true">{Array.from({length:32},(_,i)=><span key={i} style={{animationDelay:`${i%4}s`}}/>)}</div>}{children}</Appearance.Provider>;
}
export function ThemePicker(){
 const current=useContext(Appearance),{setColorScheme}=useMantineColorScheme();
 function choose(value:HubAppearance){try{localStorage.setItem(key,value);}catch{}setColorScheme(value==='light'?'light':'dark');window.dispatchEvent(new Event(event));}
 return <Menu position="bottom-end" withinPortal><Menu.Target><ActionIcon variant="subtle" color="gray" size="lg" aria-label="Selecionar tema do Hub">{current==='christmas'?<IconChristmasTree size={21}/>:current==='dark'?<IconMoon size={21}/>:<IconSun size={21}/>}</ActionIcon></Menu.Target><Menu.Dropdown><Menu.Label>Aparência do Hub</Menu.Label>{([{id:'light',label:'Claro',icon:IconSun},{id:'dark',label:'Escuro',icon:IconMoon},{id:'christmas',label:'Natal',icon:IconChristmasTree}] as const).map(({id,label,icon:Icon})=><Menu.Item key={id} onClick={()=>choose(id)} leftSection={<Icon size={17}/>} rightSection={current===id?<IconCheck size={15}/>:null}>{label}</Menu.Item>)}</Menu.Dropdown></Menu>;
}
