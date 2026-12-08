'use client';
import {createContext,useCallback,useContext,useState,type CSSProperties,type ReactNode} from 'react';
import {campaignsForDate,type LoginCampaign} from './calendar';
import styles from '@/app/login/login.module.css';
const palettes:Record<string,[string,string]>={JAN:['#152d3d','#274a55'],FEB:['#241f43','#433457'],MAR:['#302137','#654355'],APR:['#112d43','#235477'],MAY:['#292c27','#4c5141'],JUN:['#321f2d','#683542'],JUL:['#302f22','#5e5738'],AUG:['#302b24','#64543c'],SEP:['#26302c','#4c5c3b'],OCT:['#342335','#694359'],NOV:['#142e45','#295878'],DEC:['#34232b','#634049'],CHRISTMAS:['#10251b','#2c4c35'],NEW_YEAR:['#17232f','#434d53']};
export function campaignPalette(campaign:LoginCampaign){return palettes[campaign.id]||['color-mix(in srgb, '+campaign.color+' 18%, #14201b)','color-mix(in srgb, '+campaign.color+' 35%, #25382d)'];}
const SkinContext=createContext<((campaign:LoginCampaign)=>void)|null>(null);
export const useCampaignSkin=()=>useContext(SkinContext);
/** Palette state is local to the login: campaigns never change a user's saved theme. */
export function LoginCampaignFrame({children,preview=false}:{children:ReactNode;preview?:boolean}){
 const [campaign,setCampaign]=useState(()=>campaignsForDate()[0]);
 const update=useCallback((next:LoginCampaign)=>setCampaign(current=>current.id===next.id&&current.color===next.color?current:next),[]);
 const [ground,light]=campaignPalette(campaign);
 return <SkinContext.Provider value={update}><main className={`${styles.page} ${styles.campaignSkin}`} data-login-campaign={campaign.id} style={{'--login-ground':ground,'--login-light':light,'--login-accent':campaign.color,...(preview?{minHeight:600}:{} )} as CSSProperties}>{children}</main></SkinContext.Provider>;
}
