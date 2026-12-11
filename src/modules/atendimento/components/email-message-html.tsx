"use client";
import {useMemo,useSyncExternalStore} from 'react';
type Props={title:string;html:string;className?:string};
export function allowedEmailLink(href:string,base?:string){if(!href.trim())return null;try{const url=new URL(href,href.startsWith('//')?'https://email.invalid':base);return ['https:','http:','mailto:','tel:'].includes(url.protocol)?url.href:null;}catch{return null;}}
/** Untrusted markup stays sandboxed; only explicit, safe links can open outside it. */
export function prepareEmailDocument(html:string){
 const doc=new DOMParser().parseFromString(html,'text/html');
 const rawBase=doc.querySelector('base[href]')?.getAttribute('href')||'',safeBase=allowedEmailLink(rawBase),base=safeBase&&/^https?:/i.test(safeBase)?safeBase:undefined;
 doc.querySelectorAll('base,meta[http-equiv]').forEach(node=>node.remove());
 for(const link of doc.querySelectorAll('a,area')){const href=allowedEmailLink(link.getAttribute('href')||'',base);if(href){link.setAttribute('href',href);link.setAttribute('target','_blank');link.setAttribute('rel','noopener noreferrer');}else link.removeAttribute('href');}
 return '<!doctype html>'+doc.documentElement.outerHTML;
}
const subscribe=()=>()=>{},clientReady=()=>true,serverReady=()=>false;
export function EmailMessageHtml({title,html,className}:Props){
 const ready=useSyncExternalStore(subscribe,clientReady,serverReady);
 const document=useMemo(()=>ready?prepareEmailDocument(html):null,[ready,html]);
 // Mount with the complete document to avoid racing the initial blank navigation.
 if(document===null)return <div role="status" aria-label="Preparando conteúdo do e-mail" className={className}/>;
 return <iframe title={title} sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={document} className={className}/>;
}
