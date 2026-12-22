type Finding={title:string;ruleCode?:string|null;description?:string;evidence?:unknown};
export const ADJUSTMENT_SUGGESTION_LABEL="Sugestão de ajuste";
export function auditFindingSuggestion(finding:Finding):string{
 const evidence=Array.isArray(finding.evidence)?finding.evidence:[];
 const saved=evidence.find(e=>e&&typeof e==="object"&&e.label===ADJUSTMENT_SUGGESTION_LABEL&&typeof e.value==="string"&&e.value.trim());
 if(saved)return saved.value.trim();
 const key=(finding.ruleCode||finding.title).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
 const target=evidence.find(e=>e&&typeof e==="object"&&["Competência sugerida","Competência esperada"].includes(e.label)&&typeof e.value==="string"&&/^\d{4}-(0[1-9]|1[0-2])(?:-\d{2})?$/.test(e.value));
 if(/COMPETENC/.test(key))return target?`Conferir o documento de origem e, confirmada a referência, alterar a competência para ${target.value.slice(5,7)}/${target.value.slice(0,4)}. Manter a data de pagamento conforme o comprovante.`:"Conferir a nota, guia ou folha para identificar o fato gerador. Alterar a competência para o mês comprovado no documento, preservando a data real de pagamento; solicitar confirmação se o documento não estiver disponível.";
 if(/DUPLIC|REVERSAL|ESTORNO/.test(key))return "Comparar os documentos e comprovantes dos registros citados. Se a duplicidade ou o estorno for confirmado, corrigir o lançamento indevido e preservar o registro original e sua evidência. Não excluir somente pela semelhança de valor.";
 if(/TRANSITORY|SALDO|BANK_ACCOUNT/.test(key))return "Conferir a conta e os repasses, tarifas, transferências e baixas até a data final auditada. Identificar o lançamento faltante ou indevido e corrigi-lo com comprovante; não criar ajuste apenas para zerar o saldo.";
 if(/TRANSFER|YIELD|RENDIMENTO/.test(key))return "Conferir o extrato e o comprovante. Se for resgate ou movimentação entre contas próprias, registrar como transferência vinculando origem e destino; manter como rendimento somente a parcela efetivamente remunerada.";
 if(/CATEGORY|CATEGORIA/.test(key))return "Comparar a natureza do documento com o histórico e o plano de categorias do cliente. Reclassificar os registros citados para a categoria comprovada, preservando os rateios; confirmar com o gestor quando houver dúvida.";
 if(/OVERDUE|VENCID/.test(key))return "Conferir se houve pagamento ou recebimento até a data auditada. Se houver comprovante, registrar ou corrigir a baixa na conta e data corretas; se não houve liquidação, manter a pendência e encaminhar cobrança ou programação ao responsável.";
 if(key==="CA_MISSING_RECURRING")return "Pesquisar o fornecedor e a obrigação no Conta Azul, incluindo títulos pagos, descrições alteradas e vencimentos fora do recorte. Conferir a baixa e o documento antes de afirmar ausência ou criar outro lançamento; registrar a referência encontrada ou a justificativa do gestor.";
 if(/CAPEX/.test(key))return "Conferir a nota ou contrato do bem e validar a classificação com o gestor/contador. Confirmada a aquisição, reclassificar para a categoria patrimonial adequada, sem alterar o pagamento comprovado.";
 if(/INSTALLMENT|PARCEL/.test(key))return "Comparar a sequência e a quantidade de parcelas com a venda e o contrato no portal da adquirente. Corrigir apenas as parcelas comprovadamente repetidas ou indevidas, mantendo os recebíveis válidos.";
 if(/HORIZONTAL|VARIACAO|RECURRENC/.test(key))return "Comparar documentos, competências, datas de baixa e categorias dos meses citados. Identificar a causa da diferença e corrigir somente o lançamento comprovadamente ausente ou classificado incorretamente; registrar a justificativa quando a variação for legítima.";
 return "Conferir os registros e documentos citados, confirmar a causa com o gestor e corrigir o campo ou lançamento comprovadamente incorreto. Registrar o que foi alterado e anexar a evidência para nova conferência.";
}
