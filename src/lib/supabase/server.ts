import {AuthError} from "@supabase/supabase-js";
import {primaryMembershipIsActive} from "@/modules/settings/server/member-access";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();

  const client=createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options) {
          cookieStore.set({ name, value, ...options });
        },
        remove(name: string, options) {
          cookieStore.set({ name, value: "", ...options });
        },
      },
    }
  );
  const getUser=client.auth.getUser.bind(client.auth);
  client.auth.getUser=async (...args)=>{
    const result=await getUser(...args);
    if(result.data.user&&!await primaryMembershipIsActive(result.data.user.id))return {data:{user:null},error:new AuthError("Seu acesso ao Hub está inativo. Procure um administrador.",403,"MEMBER_INACTIVE")};
    return result;
  };
  return client;
}