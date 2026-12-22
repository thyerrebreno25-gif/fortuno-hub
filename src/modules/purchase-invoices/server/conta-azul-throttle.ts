import {setTimeout as delay} from "node:timers/promises";
import {prisma} from "@/lib/prisma";
export class ContaAzulRateLimitError extends Error{
 readonly status=429;readonly code="too_many_requests";
 constructor(readonly retryAt:Date){super(`O Conta Azul limitou temporariamente as consultas desta conta. Nova tentativa a partir de ${retryAt.toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo"})} (Brasília), sem iniciar a IA sobre dados incompletos.`);}
}
export function contaAzulRetryMilliseconds(header:string|null,now=Date.now()){
 const seconds=header?.trim()?Number(header):NaN;if(Number.isFinite(seconds)&&seconds>=0)return Math.max(1000,Math.ceil(seconds*1000));
 const date=header?Date.parse(header):NaN;return Number.isFinite(date)?Math.max(1000,date-now):60000;
}
// 150 ms between starts leaves room under the provider's per-ERP 10/s limit.
// Persisted slots coordinate independent functions and clients sharing an ERP.
export async function reserveContaAzulSlot(tenantKey:string,signal?:AbortSignal|null){
 signal?.throwIfAborted();
 const [row]=await prisma.$queryRaw<Array<{waitMs:number|string}>>`INSERT INTO "ContaAzulRequestThrottle" ("tenantKey","nextAllowedAt") VALUES (${tenantKey},clock_timestamp()+INTERVAL '150 milliseconds') ON CONFLICT ("tenantKey") DO UPDATE SET "nextAllowedAt"=GREATEST("ContaAzulRequestThrottle"."nextAllowedAt",clock_timestamp())+INTERVAL '150 milliseconds' RETURNING EXTRACT(EPOCH FROM ("nextAllowedAt"-clock_timestamp()-INTERVAL '150 milliseconds'))*1000 AS "waitMs"`;
 const wait=Math.max(0,Math.ceil(Number(row?.waitMs)));if(!Number.isFinite(wait))throw Error("Não foi possível coordenar a fila de consultas do Conta Azul.");
 if(wait>2000)throw new ContaAzulRateLimitError(new Date(Date.now()+wait));
 if(wait)await delay(wait,undefined,{signal:signal||undefined});
}
export async function postponeContaAzul(tenantKey:string,header:string|null){
 const milliseconds=contaAzulRetryMilliseconds(header),retryAt=new Date(Date.now()+milliseconds);
 const [row]=await prisma.$queryRaw<Array<{nextAllowedAt:Date}>>`INSERT INTO "ContaAzulRequestThrottle" ("tenantKey","nextAllowedAt") VALUES (${tenantKey},${retryAt}) ON CONFLICT ("tenantKey") DO UPDATE SET "nextAllowedAt"=GREATEST("ContaAzulRequestThrottle"."nextAllowedAt",EXCLUDED."nextAllowedAt") RETURNING "nextAllowedAt"`;
 return new ContaAzulRateLimitError(row?.nextAllowedAt?new Date(row.nextAllowedAt):retryAt);
}
