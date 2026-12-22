import {primaryMembershipIsActive} from "@/modules/settings/server/member-access";
import {RECOVERY_INTENT_COOKIE,recoveryReturnPath} from "@/lib/auth/recovery-return";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  DAILY_MFA_COOKIE_NAME, TRUSTED_DEVICE_COOKIE_NAME,
  verifyDailyMfaToken,
} from "@/lib/auth/daily-mfa";

const PUBLIC_ROUTES = [
  "/login",
  "/recuperar-senha",
  "/ativar-acesso",
  "/api/auth/member-invite",
  "/api/atendimento/gmail/webhook",
  "/api/whatsapp/webhook",
  "/api/whatsapp/uazapi/webhook",
  "/api/cron/atendimento-retention",
  "/api/cron/member-invite-reminders",
  "/api/cron/meeting-reminders",
  "/api/cron/management",
];

const AUTHENTICATION_ROUTES = ["/mfa", "/auth/signout", "/api/auth/mfa/daily"];

function matchesRoute(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

function redirectTo(request: NextRequest, pathname: string, source?: NextResponse) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const redirect=NextResponse.redirect(url);
  for(const cookie of source?.cookies.getAll()||[])redirect.cookies.set(cookie);
  return redirect;
}

export async function proxy(request: NextRequest) {
  // This service entry validates the existing cron Bearer secret in its handler.
  // Exact path and POST only: user audit pages/APIs retain login and MFA checks.
  if(request.method==="POST"&&request.nextUrl.pathname==="/api/cron/audit")return NextResponse.next({request});
  // Legacy completion emails must never open the internal application, even with a saved session.
  if(request.nextUrl.pathname==="/operacoes"&&request.nextUrl.searchParams.has("atividade")){
    return new NextResponse("Este link antigo de documentos foi desativado. Solicite à equipe Fortuno os arquivos ou um novo link de download. Este endereço não permite acesso ao Hub.",{status:410,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; sandbox"}});
  }
  if(process.env.NODE_ENV==="development"&&process.env.FORTUNO_PREVIEW==="1"&&["localhost","127.0.0.1"].includes(request.nextUrl.hostname)&&request.nextUrl.pathname==="/validation-08-12")return NextResponse.next({request});
  // Public campaigns contain only approved login artwork copy; management stays authenticated.
  if((request.method==="GET"||request.method==="HEAD")&&request.nextUrl.pathname==="/api/login-campaigns")return NextResponse.next({request});
  // The isolated document validates its own read-only report link. No Hub/API path is made public.
  if(request.method==="GET"||request.method==="HEAD")if(/^\/relatorios\/d\/[A-Za-z0-9_-]{43}$/.test(request.nextUrl.pathname))return NextResponse.next({request});
  const recoveryPath=recoveryReturnPath(request.url,request.cookies.get(RECOVERY_INTENT_COOKIE)?.value==="1");
  if(recoveryPath)return NextResponse.redirect(new URL(recoveryPath,request.url));
  if(["/api/auth/password-recovery","/api/auth/password-recovery/complete"].includes(request.nextUrl.pathname))return NextResponse.next({request});
  // The public recovery page validates its one-time token explicitly. Never run
  // login, daily-session or MFA redirects before that client-side exchange.
  if(matchesRoute(request.nextUrl.pathname,"/recuperar-senha"))return NextResponse.next({request});
  if(matchesRoute(request.nextUrl.pathname,"/satisfacao")||matchesRoute(request.nextUrl.pathname,"/api/satisfacao"))return NextResponse.next({request});
  // The public policy must remain readable even when the auth provider is unavailable.
  if (["/politica-de-privacidade", "/termos-de-servico"].includes(request.nextUrl.pathname)) return NextResponse.next({ request });
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isPublicRoute = PUBLIC_ROUTES.some((route) =>
    matchesRoute(pathname, route),
  );
  const isAuthenticationRoute = AUTHENTICATION_ROUTES.some((route) =>
    matchesRoute(pathname, route),
  );
  const isLoginPage = pathname === "/login";
  const isMfaPage = pathname === "/mfa";

  if(user&&(!isPublicRoute||isLoginPage)&&pathname!=="/auth/signout"&&!await primaryMembershipIsActive(user.id)){
    if(pathname.startsWith("/api/"))return NextResponse.json({error:"Seu acesso ao Hub está inativo. Procure um administrador.",code:"MEMBER_INACTIVE"},{status:403});
    if(isLoginPage)return response;
    return NextResponse.redirect(new URL("/auth/signout?reason=inactive",request.url));
  }
  if (!user && !isPublicRoute) {
    return redirectTo(request, "/login",response);
  }

  // Convites, webhook e encerramento de sessão não dependem do segundo fator.
  if (
    !user ||
    (isPublicRoute && !isLoginPage) ||
    (isAuthenticationRoute && !isMfaPage)
  ) {
    return response;
  }

  const factorsResult = await supabase.auth.mfa.listFactors();

  const hasVerifiedTotp = Boolean(factorsResult.data?.totp.length);
  // Only a signed seven-day grant bound to this browser can waive another challenge.
  const hasDailyVerification = await verifyDailyMfaToken(
        request.cookies.get(DAILY_MFA_COOKIE_NAME)?.value,
        user.id,
        {deviceId:request.cookies.get(TRUSTED_DEVICE_COOKIE_NAME)?.value,userAgent:request.headers.get("user-agent")||""},
      );
  // A temporary provider failure is not a revoked factor. The existing signed
  // device grant remains valid across tabs; no new trust is issued here.
  if(factorsResult.error){
    if(hasDailyVerification)return isMfaPage?redirectTo(request,"/inicio",response):response;
    return NextResponse.json({error:"Não foi possível confirmar o autenticador agora. Tente novamente.",code:"MFA_VERIFICATION_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"private, no-store","Retry-After":"5"}});
  }
  const requiresMfa = !hasVerifiedTotp || !hasDailyVerification;

  if (requiresMfa && !isMfaPage) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        {
          error: "Confirme o código do autenticador para continuar.",
          code: hasVerifiedTotp
            ? "MFA_CHALLENGE_REQUIRED"
            : "MFA_ENROLLMENT_REQUIRED",
        },
        { status: 403 },
      );
    }

    return redirectTo(request, "/mfa",response);
  }

  if (!requiresMfa && isMfaPage) {
    return redirectTo(request, "/inicio",response);
  }

  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
