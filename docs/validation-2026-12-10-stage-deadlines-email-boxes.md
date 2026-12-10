# Validação — 10/12/2026

## Prazos por etapa

- Criador informa de 1 a 365 dias úteis em cada etapa canônica, para onboarding e offboarding. A data de liberação é dia zero.
- Fins de semana, feriados nacionais e OperationHoliday da organização são excluídos. A criação projeta o cronograma; a liberação real recalcula o vencimento da próxima etapa.
- Conclusão prevista do onboarding deriva da projeção; o offboarding mantém sua data de corte autorizada. Os avisos usam o vencimento da etapa liberada.
- Campos opcionais em snapshots existentes preservam processos em andamento. Não houve alteração de dados reais.

## Caixas de tickets de e-mail

- Cliente expande A receber / A pagar / Supervisão. Filtro de caixa combina cliente, pasta, busca, paginação e permissão; a chave de navegação inclui a área.
- ServiceTicket continua sendo a entidade única por conversa. Não há duplicação por mensagem. routingArea, clientId, assignedToId e histórico continuam disponíveis para métricas de tickets.
- Novos tickets identificados derivam responsáveis ativos do cliente: receber, pagar e supervisor (com responsável geral como alternativa apenas para Supervisão). Sem responsável ativo, a caixa permanece visível e o ticket fica sem atribuição.
- UNKNOWN e GENERAL são apresentados em Supervisão. Cliente não identificado continua na triagem; conteúdo restrito ou conflito de clientes não é atribuído à empresa por palpite.
- Correção de caixa exige permissão de edição e acesso ao ticket; vincular cliente exige gestão. Ações preservam status, datas de atendimento, mensagens e marcadores de arquivamento.
- Lote usa bloqueio transacional e atualizações agrupadas por área; sem consulta por destinatário. Identificação posterior preserva atribuição existente ou removida manualmente.
- Nenhum envio real, importação retroativa ampla, criação de ticket real ou mudança de cadastro foi usado na validação.

## Relatório das 13h

- Imagem destaca o percentual geral, por squad e pessoa. O dashboard portátil deixa de usar frações no destaque individual.
- Mesma base de atividades previstas até 13h, excluindo desconsideradas. Total do squad é calculado pelos volumes, sem média simples dos percentuais individuais.
- Teste executa o JavaScript do HTML: 13/26 resulta em 50%; 10/26, em 38,4%; consolidado 23/52, em 44,2%. Corte anterior às 13h não gera alerta de meta vencida.
- O PNG é renderizado de verdade nos testes; relatórios das 08h mantêm sua estrutura.

## Publicação

Lote preparado para a janela acordada de dias úteis, sem antecipar publicação em produção.

## Resultado das verificações

- 159 testes passaram em 13 arquivos, cobrindo prazos, criação, preservação de processos, avisos, classificação, permissão, lote, filtros e execução do dashboard.
- TypeScript completo e ESLint dos arquivos alterados passaram.
- PNG das 13h renderizado e inspecionado; novo cabeçalho foi renderizado novamente (5 testes de imagem passaram).
- Histórico de atualizações e diff sem espaços inválidos conferidos. O build local não foi executado, pois o script de build aplica alterações no banco real.
