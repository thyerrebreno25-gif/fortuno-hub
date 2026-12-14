import {beforeEach,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({member:vi.fn(),permissions:vi.fn()}));
vi.mock("@/modules/assistant/auth",()=>({getMemberForModule:m.member}));
vi.mock("@/modules/permissions/permissions",()=>({getRolePermissions:m.permissions}));
import {apiUsageMember} from "./access";
beforeEach(()=>{vi.resetAllMocks();m.permissions.mockResolvedValue({SETTINGS:{canView:true,canManage:true}});});
it.each(["OPERATOR","MANAGER","CLIENT"])("bloqueia %s mesmo com permissão genérica",async role=>{m.member.mockResolvedValue({organizationId:"o",role});expect(await apiUsageMember()).toBeNull();});
it("exige visualizar e gerenciar configurações",async()=>{m.member.mockResolvedValue({organizationId:"o",role:"ADMIN"});m.permissions.mockResolvedValue({SETTINGS:{canView:true,canManage:false}});expect(await apiUsageMember()).toBeNull();});
it("permite administração válida e usa a organização autenticada",async()=>{m.member.mockResolvedValue({organizationId:"o",role:"MASTER",userId:"u"});expect(await apiUsageMember()).toMatchObject({userId:"u",organizationId:"o"});expect(m.member).toHaveBeenCalledWith("SETTINGS");});
