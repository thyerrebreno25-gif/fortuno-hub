import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({user:vi.fn(),member:vi.fn(),permissions:vi.fn(),client:vi.fn(),connection:vi.fn(),local:vi.fn(),centers:vi.fn(),current:vi.fn(),create:vi.fn()}));
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>({auth:{getUser:m.user}})}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/modules/conta-azul/cost-centers",()=>({contaAzulCostCenters:m.centers}));
vi.mock("@/lib/prisma",()=>({prisma:{organizationMember:{findFirst:m.member},client:{findFirst:m.client},contaAzulConnection:{findFirst:m.connection},costCenter:{findFirst:m.local},categoryRule:{findFirst:m.current,create:m.create}}}));
import {POST} from "./route";
const post=()=>POST(new Request("https://hub.test/api/clients/client/invoice-rules",{method:"POST",body:JSON.stringify({description:"Compra",category:"Despesas",costCenter:"Comercial"})}),{params:Promise.resolve({id:"client"})});
beforeEach(()=>{vi.resetAllMocks();m.user.mockResolvedValue({data:{user:{id:"u"}}});m.member.mockResolvedValue({organizationId:"org",role:"MASTER"});m.permissions.mockResolvedValue({CLIENTS:{canEdit:true}});m.client.mockResolvedValue({id:"client"});m.connection.mockResolvedValue({id:"connection"});m.centers.mockResolvedValue([{value:"ca",label:"Comercial"}]);m.current.mockResolvedValue(null);m.create.mockResolvedValue({id:"rule"});});
it("learns a center that exists in CA without requiring a manually created local duplicate",async()=>{
 expect((await post()).status).toBe(200);expect(m.local).not.toHaveBeenCalled();expect(m.centers).toHaveBeenCalledWith("client");expect(m.create.mock.calls[0][0].data.costCenter).toBe("Comercial");
});
it("rejects nonexistent CA centers and never falls back to a stale local center for connected clients",async()=>{
 m.centers.mockResolvedValue([]);m.local.mockResolvedValue({id:"stale"});expect((await post()).status).toBe(400);expect(m.create).not.toHaveBeenCalled();expect(m.local).not.toHaveBeenCalled();
});
it("keeps local centers available to clients using the local catalog",async()=>{
 m.connection.mockResolvedValue(null);m.local.mockResolvedValue({id:"local"});expect((await post()).status).toBe(200);expect(m.centers).not.toHaveBeenCalled();
});
it("checks permission and organization before consulting the client catalog",async()=>{
 m.permissions.mockResolvedValueOnce({CLIENTS:{canEdit:false}});expect((await post()).status).toBe(403);m.client.mockResolvedValueOnce(null);expect((await post()).status).toBe(404);expect(m.centers).not.toHaveBeenCalled();expect(m.create).not.toHaveBeenCalled();
});
