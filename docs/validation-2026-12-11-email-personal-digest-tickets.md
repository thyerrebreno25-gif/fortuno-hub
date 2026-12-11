# Validação — carteira, resumo pessoal e tickets financeiros

## Carteira e navegação

- Modo inicial MINE a cada entrada na Central. A carteira usa os responsáveis a pagar, a receber, geral e supervisor do cadastro do cliente.
- Três botões acessíveis: pesquisar, meus clientes e todos os clientes. A lupa revela a busca no escopo escolhido; ao recolher, limpa a busca para evitar filtro escondido.
- O servidor aplica a mesma carteira à listagem e aos contadores. Busca, cliente, área e paginação são combinados; a chave de navegação inclui a carteira.
- Segundo clique desmarca o cliente e limpa a área, seleção e leitura, preservando a carteira escolhida. Sem carteira vinculada, o estado vazio orienta a usar o globo.

## Leitura e links

- Botão não lido separado do botão de abrir, disponível com permissão de visualização mesmo sem edição do ticket.
- A fila existente ordena leitura, marcação manual e redirecionamento, evitando que a leitura anterior em trânsito anule a ação explícita.
- A atribuição a cliente ou área remove o cursor de leitura do destinatário na mesma transação. Sem responsável cadastrado, limpa os cursores do ticket. Status, mensagens e histórico de resolução permanecem intactos.
- HTML permanece em iframe sem scripts, mesma origem, formulários ou navegação da aba principal. Apenas popups são permitidos. Links têm protocolo validado, destino em nova aba e rel noopener noreferrer. Metas de redirecionamento e bases existentes são removidas após resolver links relativos seguros.

## Aviso individual

- Somente organização e usuário da sessão definem o resumo. O endpoint não recebe IDs de terceiros para essa consulta.
- Conclusões de ontem contam atividades distintas finalizadas pelo próprio usuário, via eventos, sem perder o registro quando uma tarefa foi reaberta depois.
- O destaque contém atividades anteriores atualmente OPEN, IN_PROGRESS ou PAUSED. BLOCKED é informado separadamente, sem somar às pendências sem impedimento. São listados os primeiros cinco itens, com total completo e link para as atividades.
- Tempo de ontem usa recorte de Brasília, proporcional nos apontamentos que atravessam a meia-noite, e inclui avulsas. Fechamento do aviso e recibo por usuário/dia permanecem iguais. Após confirmação, não consulta os indicadores pessoais novamente.
- Falha no resumo não bloqueia as atualizações nem inventa números zero.

## Tickets e períodos

- Somente ServiceTicket GMAIL/MANUAL, com cliente identificado, área ACCOUNTS_PAYABLE/ACCOUNTS_RECEIVABLE, sem merge, spam ou lixeira. Supervisão continua operável mas não entra nos indicadores financeiros solicitados.
- Recebidos: início do ticket dentro do período. Resolvidos: data de resolução ou evento STATUS_CHANGED para RESOLVED dentro do período, mesmo que tenha chegado antes ou sido reaberto depois. Cada ticket conta no máximo uma vez em cada indicador/período.
- Em aberto: posição atual, excluindo resolvidos e arquivados. Tickets resolvidos arquivados continuam no indicador histórico de resoluções.
- Atribuição por pessoa e squad usa o responsável/cadastro atual; datas do movimento usam os registros do período. A ausência de responsável é explicitada no total.
- Permissão SERVICE_CENTER controla os dados de e-mail dos relatórios; gestores consultam apenas sua equipe. O dashboard portátil recebe números e nomes de apresentação, sem os IDs internos do Hub.
- Visão geral da TV recebe uma faixa compacta de tickets dentro do bloco de indicadores, sem criar mais um quadro. Imagem e dashboard dos dois horários têm totais, equipes e pessoas.

## Segurança da validação

Sem criar processos, enviar mensagens/e-mails, modificar clientes/tickets reais ou executar build que altere o banco de produção. Testes usam dados fictícios.

## Verificações

- 115 testes em 18 arquivos passaram na rodada integrada, incluindo autenticação e escopo por organização, carteira, leitura, redirecionamento, regras de tickets, privacidade do resumo e renderização real das imagens dos dois horários.
- TypeScript completo passou. O resumo e os três controles de carteira também foram renderizados em testes de componentes.
- PNG com os novos indicadores financeiros inspecionado: totais, squads e colaboradores visíveis, com distinção entre movimento do período e saldo atual.
- A publicação seguirá as janelas de dias úteis acordadas (12h e 18h); ainda não publicada neste checkpoint.
