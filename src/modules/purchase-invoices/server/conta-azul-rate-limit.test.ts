import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({connection:vi.fn(),slot:vi.fn(),postpone:vi.fn(),network:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{contaAzulConnection:{findUnique:m.connection}}}));
vi.mock("./crypto",()=>({decryptIntegrationSecret:()=>"TEST_ACCESS",encryptIntegrationSecret:()=>"encrypted"}));
vi.mock("./conta-azul-throttle",()=>({reserveContaAzulSlot:m.slot,postponeContaAzul:m.postpone}));
vi.mock("@/modules/conta-azul/usage",()=>({trackedContaAzulFetch:(_c:unknown,_t:string,_o:string,send:()=>unknown)=>send(),markMcpToolFailure:vi.fn()}));
import {contaAzulRequest} from "./conta-azul";
beforeEach(()=>{vi.resetAllMocks();vi.stubGlobal("fetch",m.network);m.connection.mockResolvedValue({id:"connection",externalTenantId:"erp",active:true,tokenExpiresAt:new Date(Date.now()+600000),encryptedAccessToken:"encrypted"});});
it("coordinates by ERP and honors 429 cooldown without making immediate repeated requests",async()=>{
 const error=Object.assign(Error("Conta Azul em espera"),{status:429,retryAt:new Date(Date.now()+60000)});m.network.mockResolvedValue(Response.json({error:"too_many_requests"},{status:429,headers:{"Retry-After":"60"}}));m.postpone.mockResolvedValue(error);await expect(contaAzulRequest("client","/v1/financeiro/parcelas")).rejects.toBe(error);expect(m.slot).toHaveBeenCalledWith("erp",undefined);expect(m.postpone).toHaveBeenCalledWith("erp","60");expect(m.network).toHaveBeenCalledTimes(1);
});
it("does not send a request before an existing shared cooldown expires",async()=>{
 m.slot.mockRejectedValue(Object.assign(Error("Aguardar"),{status:429}));await expect(contaAzulRequest("client","/v1/financeiro/parcelas")).rejects.toMatchObject({status:429});expect(m.network).not.toHaveBeenCalled();
});
