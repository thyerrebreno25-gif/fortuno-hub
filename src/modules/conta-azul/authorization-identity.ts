import {createHash} from "node:crypto";
/** Authorization revision changes only on a new OAuth grant, not on token refresh. */
export function contaAzulAuthorizationIdentity(connection:{id:string;externalTenantId:string|null;metadata?:unknown}){
 const metadata=connection.metadata&&typeof connection.metadata==="object"&&!Array.isArray(connection.metadata)?connection.metadata as Record<string,unknown>:{};
 return createHash("sha256").update(JSON.stringify({id:connection.id,tenant:connection.externalTenantId||null,authorization:typeof metadata.authorizationRevision==="string"?metadata.authorizationRevision:"legacy"})).digest("hex");
}
