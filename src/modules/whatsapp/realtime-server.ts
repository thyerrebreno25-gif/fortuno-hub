import "server-only";
import {createHmac} from "node:crypto";
import {after} from "next/server";
import {createAdminClient} from "@/lib/supabase/admin";
// Opaque, authorized bootstrap capability. Broadcasts contain only a refresh flag, never ticket data.
export function whatsappRealtimeTopic(organizationId:string){
 const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
 return secret?"fortuno.whatsapp."+createHmac("sha256",secret).update("changes:v1:"+organizationId).digest("hex"):undefined;
}
export async function publishWhatsAppChange(organizationId:string){
 const topic=whatsappRealtimeTopic(organizationId),client=createAdminClient();if(!topic||!client)return false;
 try{
  const channel=client.channel(topic,{config:{private:false}});
  try{return (await channel.httpSend("changed",{changed:true},{timeout:2000})).success;}
  finally{await client.removeChannel(channel);}
 }catch{return false;}
}
export function queueWhatsAppChange(organizationId:string){after(async()=>{await publishWhatsAppChange(organizationId);});}
