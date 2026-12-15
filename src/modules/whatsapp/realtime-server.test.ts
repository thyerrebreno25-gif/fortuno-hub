vi.mock("server-only",()=>({}));
import {beforeEach,afterEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({send:vi.fn(),remove:vi.fn(),channel:vi.fn(),admin:vi.fn(),after:vi.fn()}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:m.admin}));
vi.mock("next/server",()=>({after:m.after}));
import {whatsappRealtimeTopic,publishWhatsAppChange,queueWhatsAppChange} from "./realtime-server";
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","fake-test-key");m.channel.mockReturnValue({httpSend:m.send});m.admin.mockReturnValue({channel:m.channel,removeChannel:m.remove});m.send.mockResolvedValue({success:true});});afterEach(()=>vi.unstubAllEnvs());
it("usa tópico opaco por organização sem vazar identificadores ou chave",()=>{
 const a=whatsappRealtimeTopic("empresa-a");expect(a).toBe(whatsappRealtimeTopic("empresa-a"));expect(a).not.toBe(whatsappRealtimeTopic("empresa-b"));expect(a).not.toContain("empresa");expect(a).not.toContain("fake-test-key");
});
it("publica apenas invalidação e não envia conteúdo ou dados de clientes",async()=>{
 expect(await publishWhatsAppChange("org")).toBe(true);expect(m.send).toHaveBeenCalledWith("changed",{changed:true},{timeout:2000});expect(m.remove).toHaveBeenCalled();
});
it("falha do canal não interfere na transação do chamado e ausência de configuração mantém fallback",async()=>{
 m.send.mockRejectedValue(Error("offline"));expect(await publishWhatsAppChange("org")).toBe(false);
 vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","");expect(whatsappRealtimeTopic("org")).toBeUndefined();expect(await publishWhatsAppChange("org")).toBe(false);
});
it("agenda a notificação após a resposta, sem bloquear a assunção",()=>{
 queueWhatsAppChange("org");expect(m.after).toHaveBeenCalledOnce();expect(m.send).not.toHaveBeenCalled();
});
