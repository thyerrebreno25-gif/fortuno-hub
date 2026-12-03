import {NextResponse,type NextRequest} from "next/server";
import {createDailyMfaToken,readDailyMfaGrant,DAILY_MFA_COOKIE_NAME,DAILY_MFA_COOKIE_MAX_AGE_SECONDS,TRUSTED_DEVICE_COOKIE_NAME} from "@/lib/auth/daily-mfa";
import {sessionDay,verifiedTotpRecently} from "@/modules/session/daily-policy";
import {createClient} from "@/lib/supabase/server";
import {prisma} from "@/lib/prisma";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:NextRequest){
 if(request.headers.get("origin")&&request.headers.get("origin")!==request.nextUrl.origin)return NextResponse.json({error:"Origem inválida."},{status:403});
 const supabase=await createClient();
 const [{data:{user}},{data:assurance,error}]=await Promise.all([supabase.auth.getUser(),supabase.auth.mfa.getAuthenticatorAssuranceLevel()]);
 if(!user)return NextResponse.json({error:"Sessão inválida."},{status:401});
 if(error||assurance?.currentLevel!=="aal2"||!verifiedTotpRecently(assurance.currentAuthenticationMethods))return NextResponse.json({error:"Confirme um novo código do autenticador para lembrar este dispositivo por 7 dias."},{status:403});
 try{
  const deviceId=crypto.randomUUID(),token=await createDailyMfaToken(user.id,{deviceId,userAgent:request.headers.get("user-agent")||""});
  const response=NextResponse.json({ok:true},{headers}),options={httpOnly:true,secure:request.nextUrl.protocol==="https:",sameSite:"lax" as const,path:"/",maxAge:DAILY_MFA_COOKIE_MAX_AGE_SECONDS};
  response.cookies.set(DAILY_MFA_COOKIE_NAME,token,options);response.cookies.set(TRUSTED_DEVICE_COOKIE_NAME,deviceId,options);
  response.cookies.set("fortuno_mfa_daily","",{...options,maxAge:0});return response;
 }catch{return NextResponse.json({error:"Não foi possível registrar a verificação deste dispositivo."},{status:500});}
}
export async function GET(request:NextRequest){
 const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"Sessão inválida."},{status:401,headers});
 const grant=await readDailyMfaGrant(request.cookies.get(DAILY_MFA_COOKIE_NAME)?.value,user.id,{deviceId:request.cookies.get(TRUSTED_DEVICE_COOKIE_NAME)?.value,userAgent:request.headers.get("user-agent")||""});
 if(!grant)return NextResponse.json({error:"Confirme o autenticador para continuar neste dispositivo.",code:"MFA_CHALLENGE_REQUIRED"},{status:403,headers});
 const profile=request.nextUrl.searchParams.get("profile")==="1"?await prisma.user.findUnique({where:{id:user.id},select:{name:true,email:true,avatar:true}}):undefined;
 return NextResponse.json({ok:true,day:sessionDay(),expiresAt:grant.expiresAt*1000,...(profile?{profile}:{})},{headers});
}
