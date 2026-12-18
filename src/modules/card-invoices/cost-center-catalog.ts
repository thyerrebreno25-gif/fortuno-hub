import type {ContaAzulOption} from "@/modules/conta-azul/financial-export";
export type InvoiceCatalogSource="LOADING"|"FORTUNO"|"CONTA_AZUL"|"CONTA_AZUL_ERROR"|"ERROR";
export const remoteCostCenters=(source:InvoiceCatalogSource)=>source==="CONTA_AZUL"||source==="CONTA_AZUL_ERROR";
export function costCenterNames(options:ContaAzulOption[]){return [...new Set(options.map(item=>item.label.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));}
export async function loadInvoiceCostCenters(clientId:string,signal:AbortSignal):Promise<string[]>{
  const response=await fetch(`/api/integrations/conta-azul/options?${new URLSearchParams({clientId,scope:"cost-centers"})}`,{cache:"no-store",signal});
  const result=await response.json() as {costCenters?:ContaAzulOption[];error?:string};
  if(!response.ok)throw new Error(result.error||"Não foi possível carregar os centros de custo do Conta Azul.");
  if(!Array.isArray(result.costCenters))throw new Error("O catálogo de centros de custo não foi recebido. Tente atualizar a lista.");
  return costCenterNames(result.costCenters);
}
