import {beforeEach,expect,it,vi} from "vitest";
const request=vi.hoisted(()=>vi.fn());
vi.mock("@/modules/purchase-invoices/server/conta-azul",()=>({contaAzulRequest:request}));
import {contaAzulCostCenters} from "./cost-centers";
beforeEach(()=>vi.resetAllMocks());
it("loads active centers of exactly the selected CA company, supporting the API's ID formats",async()=>{
 request.mockResolvedValue({itens:[{id:"b",nome:"Vendas",ativo:true},{id_centro_custo:"a",nome:"Administrativo"},{id:"old",nome:"Inativo",ativo:false}]});
 expect(await contaAzulCostCenters("client")).toEqual([{value:"a",label:"Administrativo"},{value:"b",label:"Vendas"}]);
 expect(request).toHaveBeenCalledWith("client","/v1/centro-de-custo?pagina=1&tamanho_pagina=100");
});
it("paginates sequentially so centers after the first page remain available",async()=>{
 request.mockResolvedValueOnce({itens:Array.from({length:100},(_,i)=>({id:String(i),nome:"Centro "+i}))}).mockResolvedValueOnce({itens:[{id:"last",nome:"Último"}]});
 expect(await contaAzulCostCenters("client")).toHaveLength(101);expect(request.mock.calls[1]).toEqual(["client","/v1/centro-de-custo?pagina=2&tamanho_pagina=100"]);
});
it("reports an empty catalog distinctly from malformed data or a failed API request",async()=>{
 request.mockResolvedValueOnce({itens:[]});expect(await contaAzulCostCenters("client")).toEqual([]);
 request.mockResolvedValueOnce({error:"not a catalog"});await expect(contaAzulCostCenters("client")).rejects.toThrow("inválido");
 request.mockRejectedValueOnce(Error("Conexão expirada"));await expect(contaAzulCostCenters("client")).rejects.toThrow("Conexão expirada");
});
