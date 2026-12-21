# Padrão de auditoria da diretoria

O padrão é definido em `src/modules/audit/director-standard.ts` e versionado nos resultados. Os dezoito critérios orientam o motor de conferência, o contexto fornecido à IA, o checklist do gestor e o relatório final. Não incluem dados ou exceções fixas de um cliente.

O motor propõe conferências de transferências/resgates em resultado, rendimentos, créditos de cartões, parcelas de adquirentes, conta financeira vazia, vencidos por origem e idade, variações, categorias, aquisições de bens, retiradas de sócios, histórico de classificação, competências, duplicidades e pares compensatórios. Não altera, exclui, cobra, paga ou reclassifica lançamentos.

A análise horizontal usa seis meses de histórico, variação superior a 30% e R$ 5 mil, com contexto para migração de categoria, caixa versus competência, proporção de comissões e pagamentos por pessoa/padrão trimestral. Meses fora do intervalo disponível não são considerados meses zerados. Rateios só entram nas categorias individualmente quando os valores conferem com o lançamento; não replicar o valor total em cada categoria.

Os limiares são critérios de triagem, não decisões contábeis. Aquisições relevantes exigem documento e política de classificação; retiradas exigem cadastro societário; impostos e depósitos judiciais exigem confirmação contábil. Parcelas suspeitas não são inadimplência confirmada e não autorizam exclusão.

## Cobertura

- **Conferência assistida:** houve testes sobre os campos disponíveis. Não significa conformidade.
- **Cobertura parcial:** parte do critério foi testada; faltam cadastro, janela histórica ou confirmação.
- **Dados adicionais:** a origem não forneceu os campos necessários. Campo omitido não equivale a campo vazio ou zero.
- **Gestor confirma:** conciliação, última data conciliada, períodos pendentes, saldo real do banco, portais e perguntas ao cliente.

A API de títulos não substitui um extrato completo de movimentações, nem comprova todas as transferências. A IA recebe essa limitação e as evidências da fonte. O saldo atual registrado no CA é separado do fechamento histórico e do saldo real do banco. Apenas adquirentes, cartões e contas transitórias têm a premissa de zeramento; diferenças são pontos de atenção.

## Processamento e revisão

Novas auditorias individuais e em lote passam pela IA em segmentos limitados, preservando a cobertura integral da base recebida. A conclusão só é gravada após todos os segmentos. A revisão e o encaminhamento continuam humanos. Ausência de crédito/cota pausa a análise, sem aprovar ou encerrar por regras automáticas.

A sincronização manual prepara a base do período selecionado. A preparação recorrente coleta o mês anterior e seis meses de histórico, por cliente conectado, semanalmente e em horário útil. Não cria auditorias nem envia apontamentos. Uma base integral pode ser reutilizada por até cinco minutos, apenas na mesma organização, cliente, período e conexão/tenant. Depois disso, a leitura é refeita. Pareceres só são reutilizados com dados e critérios idênticos, mantendo a origem e a data da análise.

Antes de zerar a área, o Master prepara uma cópia privada e os processamentos são pausados. A limpeza remove auditorias, seus registros e lotes, invalida trabalhos antigos e preserva o consumo real das APIs, clientes e atividades. A preparação posterior pode armazenar bases privadas sem recriar auditorias.
