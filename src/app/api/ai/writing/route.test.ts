import {beforeEach,describe,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permissions:vi.fn(),review:vi.fn()}));
vi.mock("@/modules/assistant/auth",()=>({getMemberForModule:m.member}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
vi.mock("@/modules/ai/text-review",()=>({reviewTextWithAI:m.review}));
import {POST} from "./route";
const request=(channel="EMAIL")=>new Request("http://localhost/api/ai/writing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({channel,segments:[{id:"0",text:"ola bom dia"}]})});
beforeEach(()=>{vi.resetAllMocks();m.member.mockResolvedValue({organizationId:"org",userId:"user",role:"OPERATOR"});m.permissions.mockResolvedValue({SERVICE_CENTER:{canEdit:true},WHATSAPP:{canCreate:true}});m.review.mockResolvedValue({segments:[{id:"0",text:"Olá, bom dia!"}],note:""});});
describe("permissões da revisão de escrita",()=>{
 it.each(["EMAIL","WHATSAPP"])("usa o módulo correto de %s e devolve sugestão sem envio",async channel=>{
  const response=await POST(request(channel));expect(response.status).toBe(200);
  expect(m.member).toHaveBeenCalledWith(channel==="EMAIL"?"SERVICE_CENTER":"WHATSAPP");
  expect(m.review).toHaveBeenCalledWith("org","user",expect.objectContaining({channel}));
  expect(response.headers.get("cache-control")).toBe("private, no-store");
 });
 it("nega sem sessão e para perfil somente leitura",async()=>{
  m.member.mockResolvedValue(null);expect((await POST(request())).status).toBe(403);
  m.member.mockResolvedValue({organizationId:"org",userId:"user",role:"OPERATOR"});m.permissions.mockResolvedValue({SERVICE_CENTER:{canEdit:false,canCreate:false}});
  expect((await POST(request())).status).toBe(403);expect(m.review).not.toHaveBeenCalled();
 });
 it("recusa canal inválido antes de acionar o provedor",async()=>{
  expect((await POST(request("OTHER"))).status).toBe(400);expect(m.review).not.toHaveBeenCalled();
 });
});
