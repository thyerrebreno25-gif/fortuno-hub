import type {AuditFindingDraft} from "./types";
export type ExpectedAuditTax={id:string;kind:string;title:string;dueDate:string;status:string;documentCount:number};
export type AuditTaxTitle={id:string;description:string;dueDate:string;paid:number;outstanding:number};
const fold=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
export function auditTaxMatches(description:string,kind:string){const value=fold(description);return kind==="DAS"?/^DAS(?:\b|[-:/])|\b(?:GUIA|IMPOSTO|TRIBUTO)\s+DAS\b|\bDAS\s*[-:/]|\bDAS\s+SIMPLES\b/.test(value):new RegExp("\\b"+kind.replace(/[^A-Z0-9_]/g,"")+"\\b").test(value);}
/** Missing registration is a validation, never proof of an unpaid or legally required tax. */
export function auditTaxReview(expected:ExpectedAuditTax[],titles:AuditTaxTitle[],start:string,end:string){
 const findings:AuditFindingDraft[]=[],items=expected.filter(e=>e.dueDate>=start&&e.dueDate<=end&&e.status!=="DISREGARDED");
 for(const tax of items){
  const matches=titles.filter(t=>t.dueDate.slice(0,7)===tax.dueDate.slice(0,7)&&auditTaxMatches(t.description,tax.kind));
  if(tax.status==="COMPLETED"||matches.some(t=>t.outstanding>0))continue;
  if(matches.length&&tax.documentCount>0)continue;
  const missing=matches.length===0;
  findings.push({localId:"MCP_TAX:"+tax.id,ruleCode:missing?"MCP_TAX_REGISTRATION":"MCP_TAX_DOCUMENT",flow:"PAYABLE",severity:"WARNING",title:missing?`Conferir cadastro de ${tax.title}`:`Registrar guia de ${tax.title}`,description:missing?`A obrigação está cadastrada no Hub com vencimento em ${tax.dueDate}, mas não foi encontrada na lista completa de títulos do CA consultada para este período. Isso não comprova ausência de pagamento.`:`A obrigação não tem guia registrada no Hub. Foram encontrados ${matches.length} título(s) correspondentes no CA; confira e anexe o documento, sem gerar novo pagamento.`,evidence:[{label:"Obrigação no Hub",value:tax.id},{label:"Vencimento da obrigação",value:tax.dueDate},{label:"Documentos registrados no Hub",value:String(tax.documentCount)},{label:"Títulos correspondentes no Conta Azul",value:matches.map(t=>`${t.id} · ${t.description} · pago ${t.paid.toFixed(2)} · pendente ${t.outstanding.toFixed(2)}`).join("; ")||"Não localizado no recorte por vencimento"},{label:"Sugestão de ajuste",value:missing?"Confira a guia, o vencimento e as baixas no CA antes de cadastrar ou pagar. Se estiver pago em outra referência, registre a evidência e justifique.":"Anexe a guia à obrigação já existente no Hub e registre a referência do pagamento encontrado."}]});
 }
 return {expected:items.length,documentsMissing:items.filter(i=>!i.documentCount&&i.status!=="COMPLETED").length,findings};
}
