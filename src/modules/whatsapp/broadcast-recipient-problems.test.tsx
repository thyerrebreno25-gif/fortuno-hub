import React from "react";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BroadcastRecipientProblems } from "./broadcast-recipient-problems";
it("names all conflicting clients and their destinations with a correction and return action",()=>{
 const html=renderToStaticMarkup(<MantineProvider><BroadcastRecipientProblems summary="2 destinatários precisam de revisão." onReview={()=>{}} onRemove={()=>{}} selectedClientIds={["c1"]} issues={[{code:"DUPLICATE_DESTINATION",message:"O mesmo grupo foi escolhido para dois clientes.",action:"Escolha um destino diferente para um deles.",recipients:[{clientId:"c1",ticketId:"t1",clientName:"Cliente A",destinationName:"Grupo de cobrança"},{clientId:"c2",ticketId:"t2",clientName:"Cliente B",destinationName:"Grupo financeiro"}]}]}/></MantineProvider>);
 for(const label of ["Cliente A","Cliente B","Grupo de cobrança","Grupo financeiro","O mesmo grupo foi escolhido para dois clientes.","Como corrigir:","Escolha um destino diferente para um deles.","Revisar destinatários","Remover Cliente A da seleção","Removido"])expect(html).toContain(label);
});
