# Auditorias em lote: execução e progresso

A fila é persistida no banco. A criação e o botão Continuar solicitam execução depois da resposta. Um agendamento próprio, em produção, chama /api/cron/audit somente quando há trabalho elegível e nenhuma execução ativa da organização. A preparação de bases permanece na rotina geral; mensagens e relatórios não compartilham a janela de execução das auditorias.

A aquisição de execução usa a mesma trava da organização que protege gravações e limpeza. Execuções com concessão válida não são tomadas. Concessões vencidas ou ausentes voltam à fila sem excluir clientes, auditorias, leituras ou segmentos. Uma preparação automática abandonada não bloqueia um lote solicitado. Entre ciclos, o lote pendente volta à fila, sem permanecer artificialmente em execução.

O processamento usa até 235 segundos por chamada, com margem para gravar. Uma leitura pode iniciar com janela útil superior a 75 segundos; um novo segmento de IA exige pelo menos 100 segundos restantes. A leitura reserva tempo para consultar os saldos e organizar evidências. Se uma fonte não puder ser confirmada, a limitação ou falha fica explícita. Não são usadas amostras nem substituído um saldo histórico por saldo atual.

O percentual representa etapas concluídas, não tempo restante: leitura e conferência 0–50%; detalhamento de baixas 50–65%; saldos e organização de evidências 65–74%; IA 75–99% conforme segmentos persistidos; análise concluída 100%. A aprovação do gestor é posterior. Falhas e espera por cota mantêm o progresso anterior e não chegam a 100%. Atualizações de leitura são limitadas para evitar gravações por transação financeira.

Validação: regressões em banco isolado para preparação abandonada, exclusividade da execução, isolamento de organizações e pausa de limpeza; testes de cobertura integral e retomada dos segmentos; testes dos percentuais e autenticação do agendamento. Não executar o build local, pois ele aplica configuração no banco compartilhado.

O POST exato de /api/cron/audit chega à validação do segredo do serviço sem depender de sessão de navegador. Métodos, subcaminhos e APIs de auditoria de usuários continuam no fluxo normal de login/MFA. Se o supervisor revisor estiver ativo mas não tiver permissão do módulo, um lote iniciado por administrador ativo e autorizado pode executar sob os direitos desse iniciador, sem modificar o revisor nem suas permissões. O escopo da carteira do revisor continua sendo validado, e o encaminhamento exige autorização ativa no módulo.
