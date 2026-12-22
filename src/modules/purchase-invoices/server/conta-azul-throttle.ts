import {setTimeout as delay} from "node:timers/promises";
import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/prisma";
export class ContaAzulRateLimitError extends Error{
 readonly status:number;readonly code:string;
 constructor(readonly retryAt:Date,readonly source:"PROVIDER"|"HUB_QUEUE"="PROVIDER"){
  const time=retryAt.toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo"});
  super(source==="PROVIDER"?`O Conta Azul retornou limite temporário de consultas (429). Retomada automática a partir de ${time} (Brasília). A IA aguarda a leitura completa.`:`Aguardando a fila de consultas do Hub. Retomada automática a partir de ${time} (Brasília). Isso não indica bloqueio do Conta Azul.`);
  this.status=source==="PROVIDER"?429:503;this.code=source==="PROVIDER"?"too_many_requests":"ca_hub_queue_wait";
 }
}
export function contaAzulRetryMilliseconds(header:string|null,now=Date.now()){
 const seconds=header?.trim()?Number(header):NaN;if(Number.isFinite(seconds)&&seconds>=0)return Math.max(1000,Math.ceil(seconds*1000));
 const date=header?Date.parse(header):NaN;return Number.isFinite(date)?Math.max(1000,date-now):60000;
}
// 150 ms between starts leaves room under the provider's per-ERP 10/s limit.
// Persisted slots coordinate independent functions and clients sharing an ERP.
export async function reserveContaAzulSlot(tenantKey:string,signal?:AbortSignal|null){
 signal?.throwIfAborted();
 const reservationId=randomUUID();
 // A caller that must defer does not consume a slot or push the queue forward.
 // Keep provider cooldowns separate: local scheduling is not an HTTP 429.
 const [row]=await prisma.$queryRaw<Array<{waitMs:number|string;nextAllowedAt:Date;providerRetryAt:Date|null;reservationId:string|null}>>`INSERT INTO "ContaAzulRequestThrottle" ("tenantKey","nextAllowedAt","reservationId") VALUES (${tenantKey},statement_timestamp()+INTERVAL '150 milliseconds',${reservationId}) ON CONFLICT ("tenantKey") DO UPDATE SET "nextAllowedAt"=CASE WHEN ("ContaAzulRequestThrottle"."providerRetryAt" IS NULL OR "ContaAzulRequestThrottle"."providerRetryAt"<=statement_timestamp()) AND "ContaAzulRequestThrottle"."nextAllowedAt"<=statement_timestamp()+INTERVAL '5 seconds' THEN GREATEST("ContaAzulRequestThrottle"."nextAllowedAt",statement_timestamp())+INTERVAL '150 milliseconds' ELSE "ContaAzulRequestThrottle"."nextAllowedAt" END,"reservationId"=CASE WHEN ("ContaAzulRequestThrottle"."providerRetryAt" IS NULL OR "ContaAzulRequestThrottle"."providerRetryAt"<=statement_timestamp()) AND "ContaAzulRequestThrottle"."nextAllowedAt"<=statement_timestamp()+INTERVAL '5 seconds' THEN EXCLUDED."reservationId" ELSE "ContaAzulRequestThrottle"."reservationId" END RETURNING "nextAllowedAt","providerRetryAt","reservationId",EXTRACT(EPOCH FROM ("nextAllowedAt"-clock_timestamp()-INTERVAL '150 milliseconds'))*1000 AS "waitMs"`;
 const wait=Math.max(0,Math.ceil(Number(row?.waitMs)));if(!row||!Number.isFinite(wait))throw Error("Não foi possível coordenar a fila de consultas do Conta Azul.");
 if(row.reservationId!==reservationId){
  const providerAt=row.providerRetryAt?new Date(row.providerRetryAt):null;
  throw new ContaAzulRateLimitError(providerAt&&providerAt.getTime()>Date.now()?providerAt:new Date(row.nextAllowedAt),providerAt&&providerAt.getTime()>Date.now()?"PROVIDER":"HUB_QUEUE");
 }
 if(wait)await delay(wait,undefined,{signal:signal||undefined});
 signal?.throwIfAborted();
 // A different function can receive 429 while this reserved slot is waiting.
 if(wait){const [cooldown]=await prisma.$queryRaw<Array<{providerRetryAt:Date}>>`SELECT "providerRetryAt" FROM "ContaAzulRequestThrottle" WHERE "tenantKey"=${tenantKey} AND "providerRetryAt">clock_timestamp()`;if(cooldown)throw new ContaAzulRateLimitError(new Date(cooldown.providerRetryAt));}
}
export async function postponeContaAzul(tenantKey:string,header:string|null){
 const milliseconds=contaAzulRetryMilliseconds(header),retryAt=new Date(Date.now()+milliseconds);
 const [row]=await prisma.$queryRaw<Array<{providerRetryAt:Date}>>`INSERT INTO "ContaAzulRequestThrottle" ("tenantKey","nextAllowedAt","providerRetryAt") VALUES (${tenantKey},${retryAt},${retryAt}) ON CONFLICT ("tenantKey") DO UPDATE SET "nextAllowedAt"=GREATEST("ContaAzulRequestThrottle"."nextAllowedAt",EXCLUDED."nextAllowedAt"),"providerRetryAt"=GREATEST("ContaAzulRequestThrottle"."providerRetryAt",EXCLUDED."providerRetryAt") RETURNING "providerRetryAt"`;
 return new ContaAzulRateLimitError(row?.providerRetryAt?new Date(row.providerRetryAt):retryAt);
}
