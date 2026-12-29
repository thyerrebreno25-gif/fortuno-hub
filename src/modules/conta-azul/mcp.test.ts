import {expect,it,vi} from "vitest";
vi.mock("@/modules/purchase-invoices/server/conta-azul",()=>({contaAzulMcpExchange:vi.fn()}));
vi.mock("./usage",()=>({withContaAzulUsage:(_feature:string,work:()=>unknown)=>work()}));
import {decodeMcpToolResult} from "./mcp";
it("reads structured JSON or one text JSON block, preserving content but removing variable data delimiters",()=>{expect(decodeMcpToolResult({structuredContent:{nome:"<dado_de_terceiro_123>Empresa</dado_de_terceiro_123>"}})).toEqual({nome:"Empresa"});expect(decodeMcpToolResult({content:[{type:"text",text:'{"itens":[],"itens_totais":0}'}]})).toEqual({itens:[],itens_totais:0});expect(()=>decodeMcpToolResult({isError:true,content:[]})).toThrow("recusou");expect(()=>decodeMcpToolResult({content:[{type:"text",text:"parcial"}]})).toThrow("estrutura");expect(()=>decodeMcpToolResult({content:[{type:"text",text:"[]"},{type:"text",text:"[]"}]})).toThrow("completos");});
