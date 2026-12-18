import {afterEach,expect,it,vi} from "vitest";
import {loadInvoiceCostCenters,remoteCostCenters} from "./cost-center-catalog";
afterEach(()=>vi.unstubAllGlobals());
it("requests only cost centers for the current client and keeps cancellation available",async()=>{
 const fetcher=vi.fn().mockResolvedValue(Response.json({costCenters:[{value:"1",label:" Comercial "},{value:"2",label:"Administrativo"},{value:"3",label:"Comercial"}]}));vi.stubGlobal("fetch",fetcher);const controller=new AbortController();
 expect(await loadInvoiceCostCenters("client a",controller.signal)).toEqual(["Administrativo","Comercial"]);
 expect(fetcher).toHaveBeenCalledWith("/api/integrations/conta-azul/options?clientId=client+a&scope=cost-centers",{cache:"no-store",signal:controller.signal});
});
it("does not substitute local centers when CA fails or returns malformed data",async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(Response.json({error:"Conta Azul desconectada"},{status:502})).mockResolvedValueOnce(Response.json({}));vi.stubGlobal("fetch",fetcher);const signal=new AbortController().signal;
 await expect(loadInvoiceCostCenters("c",signal)).rejects.toThrow("desconectada");await expect(loadInvoiceCostCenters("c",signal)).rejects.toThrow("não foi recebido");
 expect(remoteCostCenters("CONTA_AZUL_ERROR")).toBe(true);expect(remoteCostCenters("FORTUNO")).toBe(false);
});
