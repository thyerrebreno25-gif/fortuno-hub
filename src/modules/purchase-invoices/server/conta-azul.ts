import { prisma } from "@/lib/prisma";
import { decryptIntegrationSecret, encryptIntegrationSecret } from "./crypto";
import {reserveContaAzulSlot,postponeContaAzul} from "./conta-azul-throttle";
import {parseMcpResponse} from "@/modules/conta-azul/mcp-protocol";
import {trackedContaAzulFetch,markMcpToolFailure} from "@/modules/conta-azul/usage";

const API_URL = "https://api-v2.contaazul.com";
const TOKEN_URL = `${API_URL}/oauth/token`;
const AUTH_URL = "https://login.contaazul.com/#/oauth/authorize";
export const CONTA_AZUL_SCOPE = "openid profile aws.cognito.signin.user.admin";

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type?: string;
  scope?: string;
};

type ContaAzulErrorBody = {
  message?: string;
  error?: string;
  fault?: {
    faultstring?: string;
    detail?: { errorcode?: string };
  };
};

export class ContaAzulApiError extends Error {
  readonly responseBody: unknown;
  readonly status: number;
  readonly code: string | null;
  readonly transient: boolean;
  readonly technicalMessage: string | null;

  constructor(input: {
    responseBody?: unknown;
    message: string;
    status: number;
    code?: string | null;
    transient?: boolean;
    technicalMessage?: string | null;
  }) {
    super(input.message);
    this.responseBody = input.responseBody;
    this.name = "ContaAzulApiError";
    this.status = input.status;
    this.code = input.code || null;
    this.transient = Boolean(input.transient);
    this.technicalMessage = input.technicalMessage || null;
  }
}

function contaAzulApiError(response: Response, body: unknown, rawText: string) {
  const parsed = body && typeof body === "object" ? body as ContaAzulErrorBody : {};
  const faultString = parsed.fault?.faultstring;
  const errorCode = parsed.fault?.detail?.errorcode || null;
  const internalScriptFailure = errorCode === "steps.ScriptExecutionFailed"
    || Boolean(faultString?.includes("JS-EXTRACT-LOKI-VARIABLES"));
  const transient = internalScriptFailure
    || response.status === 408
    || response.status === 425
    || response.status === 429
    || response.status >= 500;
  const regularMessage = typeof parsed.message === "string" && parsed.message.trim()
    ? parsed.message.trim()
    : typeof parsed.error === "string" && parsed.error.trim()
      ? parsed.error.trim()
      : null;
  const message = internalScriptFailure
    ? "O Conta Azul apresentou uma falha interna temporária ao processar este lançamento."
    : regularMessage
      || (faultString && faultString.length <= 500 ? faultString : null)
      || (rawText && rawText.length <= 500 ? rawText : null)
      || `Conta Azul respondeu com erro ${response.status}.`;
  return new ContaAzulApiError({
    responseBody: body,
    message,
    status: response.status,
    code: errorCode,
    transient,
    technicalMessage: faultString || null,
  });
}

function retryDelay(response: Response, attempt: number) {
  const retryAfter = Number(response.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000, 5_000);
  return 400 * (attempt + 1);
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function requiredEnv(name: "CONTA_AZUL_CLIENT_ID" | "CONTA_AZUL_CLIENT_SECRET") {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} não configurada.`);
  return value;
}
function basicAuthorization() {
  return `Basic ${Buffer.from(`${requiredEnv("CONTA_AZUL_CLIENT_ID")}:${requiredEnv("CONTA_AZUL_CLIENT_SECRET")}`).toString("base64")}`;
}

export function isContaAzulConfigured() {
  return Boolean(
    process.env.CONTA_AZUL_CLIENT_ID?.trim() &&
      process.env.CONTA_AZUL_CLIENT_SECRET?.trim() &&
      (process.env.INTEGRATION_TOKEN_ENCRYPTION_KEY?.trim() ||
        process.env.GMAIL_TOKEN_ENCRYPTION_KEY?.trim()),
  );
}

export function getContaAzulRedirectUri(request: Request) {
  return (
    process.env.CONTA_AZUL_REDIRECT_URI?.trim() ||
    `${new URL(request.url).origin}/api/integrations/conta-azul/callback`
  );
}

export function buildContaAzulAuthorizationUrl({
  state,
  redirectUri,
}: {
  state: string;
  redirectUri: string;
}) {
  const params = new URLSearchParams({
    client_id: requiredEnv("CONTA_AZUL_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    state,
    scope: CONTA_AZUL_SCOPE,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

async function parseTokenResponse(response: Response): Promise<TokenResponse> {
  const body = (await response.json().catch(() => ({}))) as Partial<TokenResponse> & {
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !body.access_token || !body.refresh_token || !body.expires_in) {
    throw Object.assign(new Error(body.error_description || body.error || "Falha na autenticação com a Conta Azul."),{status:response.status,retryAfter:response.headers.get("retry-after")});
  }
  return body as TokenResponse;
}

export async function exchangeContaAzulCode({
  code,
  redirectUri,
}: {
  code: string;
  redirectUri: string;
}) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: basicAuthorization(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      code,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  return parseTokenResponse(response);
}

async function refreshContaAzulConnection(connectionId: string, expectedAccessToken?:string) {
 let tenantKey=connectionId;
 try {
  return await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "ContaAzulConnection" WHERE id=${connectionId} FOR UPDATE`;
   const connection=await tx.contaAzulConnection.findUnique({where:{id:connectionId}});
   if(!connection?.active)throw Error("Conta Azul não está conectada para este cliente.");
   tenantKey=connection.externalTenantId||connection.id;
   // Another instance may already have consumed the one-use refresh token.
   if(expectedAccessToken&&connection.encryptedAccessToken!==expectedAccessToken&&connection.tokenExpiresAt.getTime()>Date.now()+60000)return connection;
   const response=await fetch(TOKEN_URL,{method:"POST",headers:{Authorization:basicAuthorization(),"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({refresh_token:decryptIntegrationSecret(connection.encryptedRefreshToken),grant_type:"refresh_token"}),signal:AbortSignal.timeout(20000),cache:"no-store"});
   const tokens=await parseTokenResponse(response);
   return tx.contaAzulConnection.update({where:{id:connection.id},data:{encryptedAccessToken:encryptIntegrationSecret(tokens.access_token),encryptedRefreshToken:encryptIntegrationSecret(tokens.refresh_token),tokenExpiresAt:new Date(Date.now()+tokens.expires_in*1000),scopes:tokens.scope?.split(" ").filter(Boolean)||connection.scopes,status:"CONNECTED",active:true,lastError:null}});
  },{timeout:30000,maxWait:15000});
 }catch(error){
  const status=error&&typeof error==="object"&&"status" in error?Number(error.status):0;
  if(status===429)throw await postponeContaAzul(tenantKey,error&&typeof error==="object"&&"retryAfter" in error&&typeof error.retryAfter==="string"?error.retryAfter:null);
  // Temporary transport failures do not revoke a grant. Never overwrite a newer grant.
  if([400,401,403].includes(status))await prisma.contaAzulConnection.updateMany({where:{id:connectionId,...(expectedAccessToken?{encryptedAccessToken:expectedAccessToken}:{}),active:true},data:{status:"ERROR",lastError:error instanceof Error?error.message:"Falha ao renovar token."}});
  throw error;
 }
}

async function getValidConnection(clientId: string) {
  let connection = await prisma.contaAzulConnection.findUnique({ where: { clientId } });
  if (!connection || !connection.active) throw new Error("Conecte este cliente à Conta Azul antes de continuar.");
  if (connection.tokenExpiresAt.getTime() <= Date.now() + 60_000) {
    connection = await refreshContaAzulConnection(connection.id,connection.encryptedAccessToken);
  }
  return connection;
}

export async function contaAzulRequest<T>(
  clientId: string,
  path: string,
  init: RequestInit = {},
  retryAuth = true,
  transientAttempt = 0,
): Promise<T> {
  const connection = await getValidConnection(clientId);
  const tenantKey=connection.externalTenantId||connection.id;
  await reserveContaAzulSlot(tenantKey,init.signal);
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${decryptIntegrationSecret(connection.encryptedAccessToken)}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const response = await trackedContaAzulFetch(connection,"API",path,()=>fetch(`${API_URL}${path}`, { ...init, headers, cache: "no-store" }));
  if (response.status === 401 && retryAuth) {
    await refreshContaAzulConnection(connection.id,connection.encryptedAccessToken);
    return contaAzulRequest<T>(clientId, path, init, false, transientAttempt);
  }

  const text = await response.text();
  let body: T & { message?: string; error?: string };
  try {
    body = text
      ? JSON.parse(text) as T & { message?: string; error?: string }
      : {} as T & { message?: string; error?: string };
  } catch {
    body = {} as T & { message?: string; error?: string };
  }
  if (!response.ok) {
    if(response.status===429)throw await postponeContaAzul(tenantKey,response.headers.get("retry-after"));
    const error = contaAzulApiError(response, body, text);
    const method = (init.method || "GET").toUpperCase();
    const safeToRepeat = method === "GET" || method === "HEAD";
    if (safeToRepeat && error.transient && transientAttempt < 2) {
      await wait(retryDelay(response, transientAttempt));
      return contaAzulRequest<T>(clientId, path, init, retryAuth, transientAttempt + 1);
    }
    throw error;
  }

  await prisma.contaAzulConnection.update({
    where: { id: connection.id },
    data: { lastSyncAt: new Date(), lastError: null, status: "CONNECTED" },
  });
  return body;
}

/** Official MCP, isolated to the selected client's existing OAuth connection. */
export async function contaAzulMcpExchange(clientId:string,message:{jsonrpc:"2.0";id?:string|number;method:string;params?:unknown},session?:string|null,version?:string,retryAuth=true):Promise<{result:unknown;sessionId:string|null}>{
 const connection=await getValidConnection(clientId),tenantKey=connection.externalTenantId||connection.id;
 const signal=AbortSignal.timeout(25000);await reserveContaAzulSlot(tenantKey,signal);
 const headers=new Headers({Authorization:`Bearer ${decryptIntegrationSecret(connection.encryptedAccessToken)}`,"Content-Type":"application/json",Accept:"application/json, text/event-stream"});
 if(session)headers.set("Mcp-Session-Id",session);if(version)headers.set("MCP-Protocol-Version",version);
 const tool=message.params&&typeof message.params==="object"&&"name"in message.params&&typeof message.params.name==="string"?message.params.name:"";
 const response=await trackedContaAzulFetch(connection,"MCP",message.method+(tool?":"+tool:""),()=>fetch(`${API_URL}/mcp`,{method:"POST",headers,body:JSON.stringify(message),signal,cache:"no-store"}));
 if(response.status===401&&retryAuth){await refreshContaAzulConnection(connection.id,connection.encryptedAccessToken);return contaAzulMcpExchange(clientId,message,session,version,false);}
 if(response.status===429)throw await postponeContaAzul(tenantKey,response.headers.get("retry-after"));
 if(!response.ok)throw Error(response.status===403?"O Conta Azul não liberou este aplicativo para o MCP. Solicite a liberação do app de produção no Portal do Desenvolvedor.":`MCP indisponível (HTTP ${response.status}). Confira a conexão e a liberação do aplicativo.`);
 const text=await response.text();if(text.length>4000000)throw Error("Resposta MCP acima do limite da consulta de conexão.");
 try{const result=parseMcpResponse(text,message.id);if(result&&typeof result==="object"&&"isError"in result&&result.isError)await markMcpToolFailure(response);return {result,sessionId:response.headers.get("Mcp-Session-Id")||session||null};}catch(error){await markMcpToolFailure(response);throw error;}
}

export function decodeTokenProfile(accessToken: string) {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return {};
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
    return {
      externalTenantId: typeof data.tenant_id === "string" ? data.tenant_id : typeof data.sub === "string" ? data.sub : null,
      externalTenantName: typeof data.name === "string" ? data.name : typeof data.email === "string" ? data.email : null,
    };
  } catch {
    return {};
  }
}
