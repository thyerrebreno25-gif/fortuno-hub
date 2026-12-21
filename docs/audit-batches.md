# Auditoria de carteira

Em **Auditoria → Auditoria em lote**, o gestor escolhe equipe/carteira, período e revisor. Todos os clientes ativos desse recorte são incluídos. A visão consolidada do grupo de empresas continua na carteira; cada CNPJ tem leitura e parecer próprios.

## Leitura e andamento

- A base de títulos por vencimento e o histórico de 3 a 12 meses são consultados duas vezes, com paginações diferentes. Divergências impedem o envio à IA. Não é conciliação com extrato bancário.
- O lote usa a leitura ampliada, até 25.000 registros/32 MB por cliente, respeitando também limites de páginas e tempo da fonte. Volumes acima disso falham explicitamente; não são apresentados como uma amostra completa.
- Datas e composição de baixas são enriquecidas quando disponíveis. Falhas e saldos transitórios indisponíveis exigem conferência do gestor. Situação e saldos em aberto são os da consulta atual.
- A IA recebe segmentos de até 100 títulos/60 KB e contexto dos critérios e totais. A cobertura completa é verificada antes de liberar o parecer. Comparações entre registros de segmentos diferentes também usam o motor determinístico da base integral; o parecer da IA não garante detectar todas as irregularidades.
- Um lote ativo por organização e uma concessão temporária de processamento evitam execução duplicada. Resultados e segmentos concluídos são persistidos. O gatilho já existente de manutenção continua o processamento com a tela fechada; **Continuar agora** solicita avanço sem executar dois trabalhadores simultaneamente.
- O limite de uso da IA pausa o lote e preserva os resultados. A próxima janela diária permite retomada automática; falhas de conexão/leitura exigem correção e **Tentar pendências novamente**. Nenhum teto de gasto é aumentado.

## Validação e operadores

1. Conferir cobertura, totais, limitações e pareceres de cada cliente.
2. Decidir cada apontamento: encaminhar com orientação, operador autorizado e prazo, descartar com justificativa ou manter em revisão.
3. Salvar as decisões por página. **Concluir revisão do cliente** exige decisões para todos os apontamentos, inclusive os das outras páginas.
4. **Validar e encaminhar lote** exige todos os clientes analisados e revisados, sem pendências de decisão. O envio é uma transação única e detecta alterações posteriores à revisão.

Os ajustes entram no fluxo existente de correção e validação. O lote não finaliza auditorias ou tarefas automaticamente e não envia mensagens externas. O modo de teste do Master aceita até cinco clientes da carteira e bloqueia o encaminhamento.

## Limpeza completa

Somente o Master com permissão de exclusão pode preparar uma cópia de recuperação privada e zerar a área. A cópia preserva auditorias, documentos registrados, apontamentos, interações, checklist e lotes; fica disponível por 30 dias. A preparação interrompe os lotes. A exclusão exige a confirmação **ZERAR AUDITORIAS** e recusa uma cópia desatualizada.

A limpeza remove todas as auditorias e seus registros dependentes, lotes e artefatos de análise da organização. Clientes, tarefas, integrações e o histórico de consumo real das APIs são preservados. Um contador de geração bloqueia gravações de leituras individuais anteriores ao reset; trabalhadores do lote também precisam manter uma concessão válida antes de gravar.

## Publicação e validação

A migração `20261221000000_audit_batches` é aplicada pelo preparo de estrutura já existente no build. As tabelas privadas usam RLS e não concedem acesso aos papéis públicos. Não executar o build com conexões reais apenas para testar localmente.

Os testes cobrem carteira/permissões, inclusão de clientes desconectados, cobertura integral, retomada de segmentos, interrupção por cota, revisão paginada, envio atômico/idempotente e bloqueado no modo de teste, recuperação e reset com isolamento por organização. A migração e o SQL de envio também são exercitados em PostgreSQL isolado (PGlite). O teste real deve usar poucos clientes em modo de teste e nunca encaminhar ajustes de teste aos operadores.
