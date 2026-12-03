"use client";
import {useEffect} from "react";
// The provider session remains active; the device grant has its own fixed seven-day deadline.
export function SessionTimeout(){
 useEffect(()=>{
  const controller=new AbortController();let expiresAt=0,running=false,lastCheck=0,leaving=false;
  async function check(force=false){
   if(running||leaving||(!force&&Date.now()<expiresAt)||force&&Date.now()-lastCheck<60000)return;
   running=true;lastCheck=Date.now();
   try{
    const response=await fetch("/api/auth/mfa/daily",{cache:"no-store",signal:controller.signal});
    if(response.status===401){leaving=true;window.location.replace("/login?expired=1");return;}
    if(response.status===403){const body=await response.json();leaving=true;window.location.replace(body.code==="MEMBER_INACTIVE"?"/auth/signout?reason=inactive":"/mfa");return;}
    if(response.ok){const body=await response.json();expiresAt=Number(body.expiresAt)||0;}
   }catch{/* Temporary network failures must not end a valid session. */}finally{running=false;}
  }
  void check();const interval=setInterval(()=>void check(),60000);
  const visible=()=>{if(document.visibilityState==="visible")void check(true);};
  document.addEventListener("visibilitychange",visible);window.addEventListener("focus",visible);
  return()=>{controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",visible);window.removeEventListener("focus",visible);};
 },[]);return null;
}
