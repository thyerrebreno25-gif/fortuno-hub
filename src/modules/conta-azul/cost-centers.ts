import {apiItems,contaAzulOptions,type ContaAzulOption} from "./financial-export";
import {contaAzulRequest} from "@/modules/purchase-invoices/server/conta-azul";

/** Read the current company's full active catalog; never substitute another company or a local catalog. */
export async function contaAzulCostCenters(clientId:string):Promise<ContaAzulOption[]> {
  const options=new Map<string,ContaAzulOption>();
  for(let page=1;page<=100;page++){
    const body=await contaAzulRequest<unknown>(clientId,`/v1/centro-de-custo?pagina=${page}&tamanho_pagina=100`);
    const rows=apiItems(body);
    if(!Array.isArray(body)&&(!body||typeof body!=="object"||!['itens','items','data','conteudo'].some(key=>Array.isArray((body as Record<string,unknown>)[key])))){
      throw new Error("O Conta Azul retornou um catálogo de centros de custo inválido. Tente atualizar a lista.");
    }
    for(const item of contaAzulOptions(rows.filter(row=>row.ativo!==false)))options.set(item.value,item);
    if(rows.length<100)return [...options.values()].sort((a,b)=>a.label.localeCompare(b.label,"pt-BR"));
  }
  throw new Error("O catálogo de centros de custo é muito extenso e não foi carregado por completo. Tente novamente ou contate a gestão.");
}
