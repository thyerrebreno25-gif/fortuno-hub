export const DIRECTOR_STANDARD_VERSION=2;
export const DIRECTOR_AUDIT_STANDARD=[
 ["STATEMENT","Extrato e período","A base obrigatória é o Extrato de Movimentações do cliente. Títulos por vencimento e DRE não substituem suas linhas.","MANUAL"],
 ["UNIDENTIFIED_CATEGORY","Categoria A IDENTIFICAR","Apontar somente movimentos do período cuja categoria contenha A IDENTIFICAR. Outros e Ajustes financeiros não geram ajuste por si só.","ASSISTED"],
 ["CATEGORY_COMPARISON","Mesmo pagamento, mês anterior","Comparar apenas o pagamento correspondente do mês imediatamente anterior, com direção, fornecedor e descrição compatíveis. Mesmo fornecedor sozinho não comprova vínculo.","ASSISTED"],
 ["COMPETENCE_COMPARISON","Competência do pagamento mensal","Conferir apenas serviço mensal identificado e correspondente único no mês anterior. Mostrar competência atual, anterior e sugestão sustentada. Parcelamento não é motivo para alterar competência.","ASSISTED"],
 ["DUPLICATE","Movimentos iguais no período","Exigir ao menos duas linhas distintas do extrato no período com mesma data, descrição e valor. Uma parcela por mês não é duplicidade.","ASSISTED"],
 ["BALANCES","Saldos no fechamento","Conferir saldos na data final. Premissa de zero somente para adquirentes, cartões e contas transitórias. Conciliação e saldo do banco continuam com o gestor.","MANUAL"],
] as const;
export const directorStandardInstructions="Auditoria objetiva: somente ajustes concretos nas linhas do Extrato de Movimentações. Proibido gerar apontamentos de sócios, contratos/parcelamentos, mudanças genéricas de classificação, categorias genéricas ou competências antigas por limite arbitrário. Não duplicar o mesmo ajuste. "+DIRECTOR_AUDIT_STANDARD.map(([code,title,criterion])=>`${code} — ${title}: ${criterion}`).join("\n");