export const DAILY_MFA_COOKIE_NAME = "fortuno_mfa_weekly";
export const DAILY_MFA_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const TOKEN_VERSION = 2;
export const TRUSTED_DEVICE_COOKIE_NAME="fortuno_trusted_device";
export type DeviceBinding={deviceId:string|undefined;userAgent:string};


type DailyMfaPayload = {
  version: number;
  userId: string;
  deviceHash: string;
  issuedAt: number;
  expiresAt: number;
};

function signingSecret(): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) {
    throw new Error("A chave de assinatura da verificação semanal não está configurada.");
  }
  return secret;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

async function signingKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(signingSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createDailyMfaToken(
  userId: string,
  binding: DeviceBinding,
  now = new Date(),
): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const payload: DailyMfaPayload = {
    version: TOKEN_VERSION,
    userId,
    deviceHash: await deviceHash(binding),
    issuedAt,
    expiresAt: issuedAt + DAILY_MFA_COOKIE_MAX_AGE_SECONDS,
  };
  const encodedPayload = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(),
    new TextEncoder().encode(encodedPayload),
  );
  return `${encodedPayload}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function readDailyMfaGrant(
  token: string | undefined,
  userId: string,
  binding: DeviceBinding,
  now = new Date(),
): Promise<DailyMfaPayload|null> {
  if (!token) return null;
  try {
    const [encodedPayload, encodedSignature, extra] = token.split(".");
    if (!encodedPayload || !encodedSignature || extra) return null;
    const verified = await crypto.subtle.verify(
      "HMAC",
      await signingKey(),
      base64UrlDecode(encodedSignature),
      new TextEncoder().encode(encodedPayload),
    );
    if (!verified) return null;

    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(encodedPayload)),
    ) as Partial<DailyMfaPayload>;
    const currentTime = Math.floor(now.getTime() / 1000);
    const valid=payload.version === TOKEN_VERSION
      && payload.userId === userId
      && payload.deviceHash === await deviceHash(binding)
      && typeof payload.issuedAt === "number"
      && payload.issuedAt <= currentTime + 60
      && typeof payload.expiresAt === "number"
      && payload.expiresAt > currentTime
      && payload.expiresAt-payload.issuedAt <= DAILY_MFA_COOKIE_MAX_AGE_SECONDS;
    return valid?payload as DailyMfaPayload:null;
  } catch {
    return null;
  }
}

async function deviceHash(binding:DeviceBinding){
 if(!binding.deviceId||!/^[A-Za-z0-9_-]{32,100}$/.test(binding.deviceId))throw Error("Dispositivo não reconhecido.");
 return base64UrlEncode(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(binding.deviceId+"|"+binding.userAgent.slice(0,500)))));
}
export async function verifyDailyMfaToken(token:string|undefined,userId:string,binding:DeviceBinding,now=new Date()):Promise<boolean>{return Boolean(await readDailyMfaGrant(token,userId,binding,now));}
