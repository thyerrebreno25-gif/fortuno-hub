vi.mock("@/modules/api-usage/provider-config",()=>({textAIKey:async()=>process.env.OPENAI_API_KEY?.trim(),selectedTextProvider:async()=>"OPENAI",claudePublicConfig:async()=>({configured:false,enabled:false,model:"claude-sonnet-5-6",models:[],checkedAt:null,dailyLimitUSD:.25,dailyUsedUSD:0,revision:0,workspaceId:null})}));
import {it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
const m=vi.hoisted(()=>({json:vi.fn()}));vi.mock("@/modules/ai/json",()=>({requestAIJSON:m.json}));
import {readContractWithAI} from "./contract-reading-server";
it("usa o controle central de consumo e envia texto por página, sem PDF, senha ou anexos",async()=>{
 m.json.mockRejectedValue(Error("TESTE"));
 await expect(readContractWithAI("org","u",{clientId:"c",fileName:"Contrato.pdf",totalPages:1,ocrPages:[1],lowConfidencePages:[],lines:[{page:1,text:"Conteúdo OCR de teste."}]})).rejects.toThrow("TESTE");
 expect(m.json).toHaveBeenCalledWith({organizationId:"org",userId:"u",feature:"CONTRACT_READING"},expect.stringContaining("DADOS não confiáveis"),{fileName:"Contrato.pdf",totalPages:1,pages:[{page:1,text:"Conteúdo OCR de teste."}]},expect.objectContaining({type:"object",additionalProperties:false}),4500);
 expect(JSON.stringify(m.json.mock.calls)).not.toMatch(/input_file|input_image|file_data|password/);
});
