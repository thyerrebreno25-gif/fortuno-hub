import type {Task,Stage} from "./project-types";

const task = (id: string, title: string, tip: string, estimatedMinutes = 30): Task => ({
  id, title, tip, estimatedMinutes, trackedSeconds: 0, runningSince: null, status: "NOT_STARTED", comments: [],
});

export const legacyStandardStages = (): Stage[] => [
  {
    id: "commercial", name: "Comercial e formalização", department: "Depto. Comercial", weight: 8,
    tasks: [
      task("commercial-data", "Coletar dados cadastrais e do responsável", "Solicite CNPJ, dados do responsável, contato financeiro, ramo, regime tributário e sistema atual.", 45),
      task("commercial-contract", "Elaborar e enviar contrato no D4Sign", "Validar pacote, cláusulas, testemunhas, datas e responsáveis antes do envio.", 45),
      task("commercial-signature", "Acompanhar assinatura até a conclusão", "Registrar cada contato realizado e manter a pendência atualizada.", 30),
      task("commercial-crm", "Conferir CRM e oficializar ganho", "Revise CNPJ, valor, data de fechamento, ramo, fonte e informações estratégicas.", 30),
      task("commercial-handoff", "Realizar passagem de bastão comercial", "O comercial deve transferir contexto, confiança, expectativas, riscos e promessas para a operação.", 60),
    ],
  },
  {
    id: "preparation", name: "Preparação pré-kickoff", department: "Depto. Gerencial I", weight: 8,
    tasks: [
      task("prep-kit", "Enviar guia de próximos passos e checklist", "Aproveite o momento após o fechamento para antecipar documentos, certificado e acessos.", 30),
      task("prep-contact", "Cadastrar contato no padrão da empresa", "Use o padrão [NOME E SOBRENOME] | [EMPRESA].", 10),
      task("prep-group", "Criar grupo BPO | Empresa e enviar boas-vindas", "Inclua logo, mensagem adaptada e contatos adicionais.", 20),
      task("prep-meeting", "Agendar 1ª reunião de onboarding", "Priorize formato presencial e inclua o comercial para a passagem de confiança.", 20),
      task("prep-schedule", "Elaborar cronograma de 30 dias", "Planeje 15 dias de parametrização e 15 dias de operação assistida e validação.", 40),
      task("prep-ca", "Mapear situação do Conta Azul", "Identifique se possui CA, se está em outro painel ou se utiliza outro controle.", 30),
    ],
  },
  {
    id: "kickoff", name: "1ª reunião de onboarding", department: "Depto. Gerencial I", weight: 7,
    tasks: [
      task("kickoff-prepare", "Preparar roteiro, documentos e dúvidas", "Revise negociação, sistemas informados e pendências antes da reunião.", 40),
      task("kickoff-map", "Mapear jornada financeira do cliente", "Documente fluxo de recebimentos, pagamentos, aprovações, sistemas e responsáveis.", 120),
      task("kickoff-window", "Definir janela de pagamentos", "Registre dias, horários, aprovadores, exceções e política de urgência.", 30),
      task("kickoff-expectations", "Registrar expectativas, dores e riscos", "Transforme expectativas em resultados esperados e riscos monitoráveis.", 30),
      task("kickoff-followup", "Enviar ata, combinados e pendências", "Consolide cronograma, acessos, documentos, responsáveis e próxima reunião.", 45),
    ],
  },
  {
    id: "access", name: "Acessos operacionais", department: "Depto. Gerencial I", weight: 14,
    tasks: [
      task("access-banks", "Solicitar e validar acessos bancários", "Teste saldo, extrato, DDA, aplicações e agendamento para cada banco.", 180),
      task("access-receipts", "Solicitar e validar meios de recebimento", "Mapeie adquirentes, plataformas, relatórios, taxas e periodicidade.", 120),
      task("access-systems", "Validar sistemas e controles atuais", "Teste acessos e registre limitações, dependências e responsáveis.", 90),
      task("access-docs", "Receber planilhas, contratos e documentos", "Confirme integridade dos arquivos e registre o que ainda está pendente.", 60),
      task("access-blocker", "Resolver gargalos técnicos", "Quando houver bloqueio, agende reunião rápida de 30 a 40 minutos e registre o histórico.", 60),
    ],
  },
  {
    id: "second-meeting", name: "2ª reunião e desenho dos processos", department: "Depto. Gerencial I", weight: 9,
    tasks: [
      task("second-analysis", "Apresentar análise dos sistemas e dúvidas", "Mostre riscos, controles paralelos, retrabalho e informações faltantes.", 90),
      task("second-ar", "Documentar processo de contas a receber", "Defina vendas, notas, boletos, contratos, cobrança, inadimplência e conciliação.", 120),
      task("second-ap", "Documentar processo de contas a pagar", "Defina envio, aprovação, janela, urgências, descrições, cartões e empréstimos.", 120),
      task("second-integrations", "Realizar integrações e ajustes iniciais", "Integre bancos, recebimentos, e-mail e ajuste saldos quando necessário.", 180),
    ],
  },
  {
    id: "management", name: "Análise gerencial", department: "Depto. Gerencial I", weight: 8,
    tasks: [
      task("mgmt-systems", "Analisar sistemas e estrutura financeira", "Avalie aderência, riscos, automações e oportunidades de melhoria.", 90),
      task("mgmt-chart", "Revisar plano de contas e categorias", "Identifique duplicidades, lacunas e necessidade de padronização.", 120),
      task("mgmt-dre", "Validar estrutura da DRE", "Confirme categorias, grupos e visão gerencial desejada.", 120),
      task("mgmt-advice", "Registrar recomendações consultivas", "Sugira bancos, plataformas, controles, indicadores e melhorias de processo.", 90),
    ],
  },
  {
    id: "ar", name: "Implantação de contas a receber", department: "Operação", weight: 13,
    tasks: [
      task("ar-methods", "Mapear e integrar meios de recebimento", "Cadastre adquirentes, acessos, taxas e integração com o sistema financeiro.", 180),
      task("ar-overdue", "Conferir contas vencidas e a vencer", "Valide carteira, documentos, responsáveis e divergências.", 120),
      task("ar-services", "Cadastrar serviços, contratos e recorrências", "Padronize nomes, vencimentos, valores e regras de faturamento.", 180),
      task("ar-billing", "Definir emissão de notas e boletos", "Registre particularidades fiscais, nomenclatura e canal de envio.", 90),
      task("ar-reconcile", "Realizar conciliação inicial", "Conciliar o mês de competência, tratar transferências, rendimentos e diferenças.", 240),
      task("ar-report", "Enviar relatório de inadimplência", "Solicite validação do cliente e registre o retorno.", 60),
    ],
  },
  {
    id: "ap", name: "Implantação de contas a pagar", department: "Operação", weight: 13,
    tasks: [
      task("ap-obligations", "Conferir obrigações, atrasos e previsões", "Mapeie contas, impostos, empréstimos, parcelamentos e recorrências.", 180),
      task("ap-operators", "Validar operadores e permissões bancárias", "Teste perfis e apoie o cliente na correção das pendências.", 120),
      task("ap-recurring", "Cadastrar gastos recorrentes", "Use o padrão definido, categorias e centros de custo.", 180),
      task("ap-punctual", "Cadastrar gastos pontuais", "Valide documentos, datas, categorias e aprovadores.", 120),
      task("ap-cards", "Mapear cartões e faturas", "Registre banco, bandeira, final, responsável, fechamento, vencimento e processo de envio.", 120),
    ],
  },
  {
    id: "payment-window", name: "Primeira janela de pagamentos", department: "Operação", weight: 10,
    tasks: [
      task("window-prepare", "Preparar e revisar títulos", "Confira documentos, vencimentos, categorias, contas e aprovadores.", 120),
      task("window-approval", "Enviar para aprovação e registrar retorno", "Mantenha evidência das aprovações e pendências.", 60),
      task("window-schedule", "Agendar pagamentos", "Valide conta, data, valor e favorecido antes de concluir.", 120),
      task("window-check", "Validar agendamentos e corrigir rejeições", "Revise todos os agendamentos e registre falhas e ajustes.", 90),
      task("window-feedback", "Coletar retorno do cliente", "Avalie clareza do fluxo, cumprimento da janela e pontos de melhoria.", 30),
    ],
  },
  {
    id: "stabilization", name: "Estabilização e resultados", department: "Gerencial + Operação", weight: 7,
    tasks: [
      task("stable-follow", "Acompanhar operação assistida", "Monitore contas a pagar, receber, conciliação e pendências após a primeira janela.", 240),
      task("stable-adjust", "Corrigir processos e documentação", "Atualize instruções, responsáveis e controles conforme os testes.", 120),
      task("stable-results", "Realizar reunião de apresentação de resultados", "Apresente diagnóstico, indicadores, melhorias, pendências e recomendações.", 120),
    ],
  },
  {
    id: "closure", name: "Encerramento e passagem operacional", department: "Gerencial", weight: 3,
    tasks: [
      task("close-report", "Preencher relatório descritivo final", "Consolide decisões, processos, acessos, riscos e pendências aceitas.", 90),
      task("close-handoff", "Realizar passagem para operadores fixos", "Garanta que responsáveis, substitutos e rotinas estejam definidos.", 60),
      task("close-approval", "Obter aceite gerencial e operacional", "Registre aceite interno e confirmação do cliente.", 30),
      task("close-client", "Criar cliente na base operacional", "Ao concluir 100%, gerar automaticamente cliente, bancos, cartões, adquirentes e configurações.", 15),
    ],
  },
];
