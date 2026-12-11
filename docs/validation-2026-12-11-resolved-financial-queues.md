# Validação — tickets resolvidos e filas financeiras

- A receber e A pagar combinam o setor com status diferente de RESOLVED, preservando busca, cliente, carteira e autorização.
- A classificação financeira não é alterada: histórico e indicadores de tickets resolvidos continuam usando a área original.
- Agrupamento de contadores inclui status: total do cliente mantém resolvidos, mas contadores financeiros os excluem. Supervisão mantém a regra anterior.
- Pastas gerais removem cliente/área ao navegar. Os contadores gerais ignoram esses filtros, preservando carteira e permissões.
- Resolver fecha a leitura após sucesso e atualiza a fila; falha mantém o ticket aberto e mostra o erro. Selecionar área retorna a GENERAL.
- Sem migração, alteração de tickets reais ou consultas adicionais. Não altera arquivamento/lixeira nem o registro de resolução.
- Regressão: 31 testes em 5 arquivos, incluindo ambas as filas, escopo de autorização e indicadores históricos, passaram.
- Verificação final: TypeScript completo, ESLint dos arquivos alterados, histórico de versões e git diff --check passaram. Nenhum ticket de produção foi alterado para testes.
