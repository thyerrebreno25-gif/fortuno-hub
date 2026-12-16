import {afterEach,beforeEach,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({admin:vi.fn(),from:vi.fn(),sign:vi.fn()}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:m.admin}));
import {completionDocumentDownloads,COMPLETION_DOWNLOAD_SECONDS} from "./completion-documents";
const input={organizationId:"org",activityId:"activity",documents:[{name:"Relatório.pdf",storagePath:"org/activity/document.pdf"}]};
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://storage.example.test");m.admin.mockReturnValue({storage:{from:m.from}});m.from.mockReturnValue({createSignedUrl:m.sign});m.sign.mockResolvedValue({data:{signedUrl:"https://storage.example.test/storage/v1/object/sign/operation-attachments/org/activity/document.pdf?token=only-file"},error:null});});
afterEach(()=>vi.unstubAllEnvs());
it("assina somente o arquivo da atividade, para download e sem link ou sessão do Hub",async()=>{
 const result=await completionDocumentDownloads(input);
 expect(m.from).toHaveBeenCalledWith("operation-attachments");
 expect(m.sign).toHaveBeenCalledWith("org/activity/document.pdf",COMPLETION_DOWNLOAD_SECONDS,{download:"Relatório.pdf"});
 expect(result[0].url).not.toContain("/operacoes");
 expect(result[0].url).not.toContain("/auth");
});
it.each(["other/activity/file","org/other/file","org/activity/../other/file","org/activity/./file","org/activity/dir\\file"])("não assina caminho fora da atividade ou manipulado: %s",async storagePath=>{
 await expect(completionDocumentDownloads({...input,documents:[{name:"x",storagePath}]})).rejects.toThrow("inválida");
 expect(m.sign).not.toHaveBeenCalled();
});
it("não usa endereço interno como alternativa quando o armazenamento falha",async()=>{
 m.sign.mockResolvedValue({data:null,error:{message:"falha"}});
 await expect(completionDocumentDownloads(input)).rejects.toThrow("Nenhum link interno");
});
it.each(["https://evil.example/download","https://storage.example.test/operacoes","http://storage.example.test/storage/v1/object/sign/operation-attachments/file"])("rejeita destino inesperado: %s",async signedUrl=>{
 m.sign.mockResolvedValue({data:{signedUrl},error:null});
 await expect(completionDocumentDownloads(input)).rejects.toThrow("Endereço");
});
it("sem documentos não cria nenhuma capacidade de acesso",async()=>{
 expect(await completionDocumentDownloads({...input,documents:[]})).toEqual([]);
 expect(m.admin).not.toHaveBeenCalled();
});
