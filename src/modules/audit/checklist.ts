const DIRECTOR_AUDIT_CHECKLIST = [
  {
    category:"Padrão da diretoria",
    title:"Confirmar cadastro de sócios, contas ativas, adquirentes, plano de categorias e uso de centro de custo.",
    description:"Dados não disponíveis não significam conformidade. Confirme quem são os sócios, a separação de pró-labore/lucros, receitas por produto e se o cliente usa centro de custo; ausência de centro de custo não é erro se ele não utiliza.",
  },
  {
    category:"Padrão da diretoria",
    title:"Revisar as explicações das variações e as perguntas pendentes com o cliente.",
    description:"Antes de concluir, conferir troca de categoria, caixa versus competência, comissões proporcionais à receita e pagamentos por pessoa/padrão trimestral. Confirmar favorecidos, natureza de depósitos judiciais, estornos de cartão, compras de bens e parcelas de adquirentes. Nenhum apontamento autoriza exclusão, cobrança ou reclassificação automática.",
  },
] as const;

export const DEFAULT_AUDIT_CHECKLIST = [
  {
    category: "Base da auditoria",
    title: "Confirmar se o Extrato de Movimentações e a DRE cobrem todas as competências auditadas.",
    description: "Valide período, empresa, competência e se não faltou página ou conta na emissão dos relatórios.",
  },
  {
    category: "Saldos bancários",
    title: "Conferir se o saldo de cada conta bancária bate com o saldo registrado no sistema.",
    description: "Esta confirmação é feita pelo líder com os saldos externos das contas, mesmo quando a informação não consta nos PDFs.",
  },
  {
    category: "Conciliações",
    title: "Confirmar se todas as conciliações bancárias, de cartões e adquirentes estão concluídas.",
    description: "Qualquer conta ou período não conciliado deve ser direcionado ao operador responsável.",
  },
  {
    category: "Títulos vencidos",
    title: "Revisar contas a pagar e a receber vencidas e registrar a justificativa das pendências.",
    description: "Verifique títulos vencidos fora dos relatórios e envie divergências ao operador com prazo de correção.",
  },
  {
    category: "Competência",
    title: "Validar se receitas e despesas foram registradas na competência correta.",
    description: "Observe principalmente pagamentos antecipados, provisões, impostos, folha e lançamentos feitos em mês diferente do fato gerador.",
  },
  {
    category: "Obrigações fiscais",
    title: "Confirmar impostos e encargos recorrentes em todos os meses do período.",
    description: "Inclui DAS, DARF, FGTS, INSS, IRRF e outras obrigações aplicáveis ao cliente.",
  },
  {
    category: "Folha de pagamento",
    title: "Confirmar salários, férias, décimo terceiro e demais itens de folha aplicáveis ao período.",
    description: "Compare a recorrência mensal e investigue ausência ou variação material.",
  },
  {
    category: "Sócios",
    title: "Validar o pró-labore mensal e eventuais encargos relacionados.",
    description: "Confirme o pagamento e a competência do pró-labore e do INSS correspondente.",
  },
  {
    category: "Despesas recorrentes",
    title: "Confirmar água, energia, internet, aluguel, honorários e demais recorrências aplicáveis.",
    description: "Compare as competências da DRE e valide se uma despesa recorrente deixou de aparecer ou variou de forma relevante.",
  },
  {
    category: "Revisão final",
    title: "Revisar todos os apontamentos e concluir o fluxo Líder → Operador → Líder.",
    description: "A auditoria só deve ser concluída depois que as correções retornarem ao líder e forem validadas.",
  },
  ...DIRECTOR_AUDIT_CHECKLIST,
] as const;

export const CONTA_AZUL_AUDIT_CHECKLIST = [
  {
    category: "Base da auditoria",
    title: "Confirmar se o período e as contas financeiras analisadas correspondem ao fechamento.",
    description: "A análise automática usa os títulos de Contas a Pagar e Contas a Receber disponíveis na API do Conta Azul.",
  },
  {
    category: "Saldos bancários",
    title: "Conferir os saldos bancários externos com os saldos das contas correntes no Conta Azul.",
    description: "A API fornece o saldo do Conta Azul, mas a confirmação do saldo real do banco continua dependendo do extrato bancário.",
  },
  {
    category:"Contas transitórias",
    title:"Confirmar saldo zero de adquirentes, cartões e contas transitórias no fechamento.",
    description:"Investimentos, poupança, caixa e contas correntes ficam fora desta regra. Saldo indisponível deve ser conferido manualmente, nunca considerado zerado.",
  },
  {
    category: "Conciliações",
    title: "Registrar a conferência manual das conciliações, última data conciliada e dias pendentes de cada conta.",
    description: "A IA não comprova esses dados. Compare com o banco e com os portais de adquirentes, incluindo contas sem uso, e direcione períodos pendentes ao operador.",
  },
  {
    category: "Exceções automáticas",
    title: "Revisar recorrências ausentes, títulos vencidos, abertos, duplicados, competências, categorias e valores divergentes.",
    description: "Os apontamentos são separados entre Contas a Pagar e Contas a Receber e devem ser confirmados antes do envio.",
  },
  ...DIRECTOR_AUDIT_CHECKLIST,
  {
    category: "Revisão final",
    title: "Concluir o fluxo Líder → Operador → Líder para todas as divergências confirmadas.",
    description: "A auditoria só deve ser encerrada depois que as correções retornarem e forem validadas.",
  },
] as const;
