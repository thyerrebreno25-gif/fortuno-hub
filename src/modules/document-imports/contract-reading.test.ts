import {describe,it,expect} from "vitest";
import {contractReadingInput,prepareAIContract,contractNeedsAI} from "./contract-reading";
import {reviewIssues} from "./model";
import {parseContract} from "./parsers";
const text="CONTRATANTE Associação Exemplo CNPJ 12.345.678/0001-90. CONTRATADA Escritório Exemplo CNPJ 98.765.432/0001-10. Objeto: consultoria. Valor total R$ 12.000,00 em 12 parcelas mensais de R$ 1.000,00. Primeira parcela em 05/01/2027. Assinado em 15 de dezembro de 2026. Pagamento por boleto.";
const input=contractReadingInput.parse({clientId:"c",fileName:"contrato.pdf",totalPages:1,ocrPages:[1],lowConfidencePages:[],lines:[{page:1,text}]});
const raw=()=>({buyer:"Associação Exemplo",buyerDocument:"12.345.678/0001-90",seller:"Escritório Exemplo",sellerDocument:"98.765.432/0001-10",description:"consultoria",originalDate:"2026-12-15",firstDueDate:"2027-01-05",installments:12,amountCents:100000,totalCents:1200000,frequency:"MONTHLY",dueDay:5,paymentMethod:"BOLETO_BANCARIO",feeType:"FIXED_INSTALLMENTS",contractStatus:"FIXED_TERM",summary:"Doze parcelas fixas.",warnings:[],evidence:[
 {field:"buyer",page:1,quote:"CONTRATANTE Associação Exemplo"},{field:"buyerDocument",page:1,quote:"CNPJ 12.345.678/0001-90"},{field:"seller",page:1,quote:"CONTRATADA Escritório Exemplo"},{field:"sellerDocument",page:1,quote:"CNPJ 98.765.432/0001-10"},{field:"description",page:1,quote:"Objeto: consultoria"},
 {field:"originalDate",page:1,quote:"Assinado em 15 de dezembro de 2026"},{field:"firstDueDate",page:1,quote:"Primeira parcela em 05/01/2027"},{field:"installments",page:1,quote:"em 12 parcelas mensais"},{field:"frequency",page:1,quote:"12 parcelas mensais"},
 {field:"amountCents",page:1,quote:"parcelas mensais de R$ 1.000,00"},{field:"totalCents",page:1,quote:"Valor total R$ 12.000,00"},{field:"paymentMethod",page:1,quote:"Pagamento por boleto"}
]});
describe("extração de contratos com evidências",()=>{
 it("preenche dados sustentados no texto e bloqueia validação antes da conferência",()=>{
  const review=prepareAIContract(raw(),input);
  expect(review).toMatchObject({buyer:"Associação Exemplo",buyerDocument:"12345678000190",originalDate:"2026-12-15",firstDueDate:"2027-01-05",amountCents:100000,totalCents:1200000,installments:12,reading:{source:"OCR_AI",reviewed:false,requiresManualSchedule:false}});
  expect(reviewIssues(review).join(" ")).toContain("evidências");
  expect(reviewIssues({...review,reading:{...review.reading!,reviewed:true}})).toEqual([]);
 });
 it("descarta citações inexistentes e valor monetário divergente do trecho",()=>{
  const ai=raw();ai.amountCents=900000;ai.buyerDocument="11111111111111";ai.evidence.push({field:"firstDueDate",page:1,quote:"Trecho que não consta no contrato."});
  const review=prepareAIContract(ai,input);expect(review.amountCents).toBe(0);expect(review.buyerDocument).toBe("");expect(review.warnings.join(" ")).toContain("descartados");
 });
 it("não inventa primeira data a partir de evento relativo nem troca quantidade",()=>{
  const ai=raw();ai.firstDueDate="2030-01-05";ai.installments=24;
  const review=prepareAIContract(ai,input);expect(review.firstDueDate).toBe("");expect(review.installments).toBe(0);
 });
 it("contrato misto preserva apenas proposta fixa e exige confirmação manual",()=>{
  const ai=raw();ai.feeType="MIXED";
  const review=prepareAIContract(ai,input);
  expect(review.installments).toBe(12);expect(review.totalCents).toBe(1200000);
  expect(reviewIssues({...review,reading:{...review.reading!,reviewed:true}}).join(" ")).toContain("manualmente");
 });
 it("mensalidade indeterminada não vira quantidade inventada nem total futuro",()=>{
  const ai=raw();ai.feeType="MONTHLY_OPEN_ENDED";
  const review=prepareAIContract(ai,input);expect(review.installments).toBe(0);expect(review.totalCents).toBe(0);expect(review.reading?.requiresManualSchedule).toBe(true);
 });
 it("sinaliza baixa confiança e possível encerramento sem gerar cobrança",()=>{
  const review=prepareAIContract(raw(),{...input,fileName:"Contrato encerrado.pdf",lowConfidencePages:[1]});
  expect(review.warnings.join(" ")).toMatch(/baixa confiança/);expect(review.warnings.join(" ")).toMatch(/encerrado/);
 });
 it("a IA não lê contrato parcial ou página além dos limites",()=>{
  expect(contractReadingInput.safeParse({...input,totalPages:2}).success).toBe(false);
  expect(contractReadingInput.safeParse({...input,totalPages:41}).success).toBe(false);
 });
 it("layout textual desconhecido também é encaminhado à IA",()=>{
  const lines=[{page:1,text}];expect(contractNeedsAI(lines,parseContract(lines))).toBe(true);
 });
 it("dados inválidos não são aceitos como resposta financeira",()=>expect(()=>prepareAIContract({...raw(),amountCents:-100},input)).toThrow());
});
