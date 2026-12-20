# Auditoria: carteira, área do cliente e indicadores

Implementação visual aprovada pelo usuário em 20/12/2026. A liberação da nova integração de IA e da leitura financeira será posterior à validação em um único cliente.

## Entregue nesta etapa

- Entrada da Auditoria em três telas: Carteira de clientes, Auditoria do cliente e Indicadores.
- Filtro inicial de squad, com opção de todos os squads e preferência por organização/usuário.
- Programação proveniente das ocorrências reais de rotinas quinzenais; nenhuma data fixa de quinzena é presumida.
- Vínculo opcional da auditoria à atividade, validado por organização, cliente e rotina. A atividade não é alterada ou concluída pelo vínculo.
- Fluxo anterior de análise, checklist, encaminhamento, correção, validação e relatório preservado no componente client-workspace.
- Carteira conserva ajustes pendentes de ciclos anteriores. Auditorias sem vínculo não são consideradas auditorias concluídas do ciclo atual.
- Grupos de empresas consolidados na consulta; criação e revisão continuam no CNPJ de origem.
- Indicadores com numerador e denominador do mesmo conjunto e indicação explícita de volume/datas ausentes. Taxa não é inferida a partir de quantidade de apontamentos.
- Cabeçalho do PDF final usa os elementos de marca dos relatórios de reuniões. Conteúdo e regras de fechamento preservados.

## Limites preservados

A consulta da carteira não chama o Conta Azul nem a OpenAI. A análise continua usando o motor atual. Nenhum novo agendamento de sincronização foi ativado. Não foi criada uma cópia mensal das movimentações nesta etapa. O fluxo existente de leitura do Conta Azul continua disponível.

As permissões permanecem as da Auditoria: operadores acessam suas correções; administradores acessam o histórico da organização; demais auditores acessam seus próprios resultados. O seletor de squad não amplia esse acesso.

## Piloto seguinte, ainda não executado

1. Piloto autorizado exclusivamente para HB Rodrigues: confirmar o cadastro/CNPJ, definir o período e conferir a conexão e as permissões existentes. Não ampliar a nova leitura ou a IA para outros clientes antes da validação.
2. Comparar paginação, quantidade, valores e período dos registros lidos com a fonte. Identificar explicitamente leituras parciais.
3. Definir a base mensal, atualização incremental e integridade antes de ativar uma carga periódica para outros clientes.
4. Validar a IA com evidências por apontamento, limitação de acesso ao cliente do piloto, consumo registrado e sem alterações financeiras automáticas.
5. Conferir o resultado, checklist, ajustes dos operadores e PDF final com o gestor. Somente então ampliar a liberação.

## Piloto restrito preparado em 20/12/2026

- Guardas no servidor exigem Master, organização, ID e CNPJ exatos da HB Rodrigues. Outros clientes não podem chamar o piloto.
- Período selecionado na sessão do usuário: 01 a 30/11/2026, com histórico de 01/08 a 31/10/2026.
- A leitura inicial do motor atual registrou 13 títulos do mês, 39 do histórico e dois apontamentos. Essa leitura inicial não utilizou IA.
- O piloto lê a base novamente com páginas de até 1.000 itens e uma conferência com páginas de 7 itens. Compara todos os IDs, datas, classificações e valores em centavos, recusando divergência, duplicação, amostragem implícita e resposta incompleta.
- A cópia integral conferida fica no armazenamento privado de artefatos existente por 30 dias, vinculada à organização, auditoria e período. Isso não ativa sincronização mensal para a carteira.
- A IA recebe todos os registros dessa cópia, avalia os apontamentos do motor e pode sinalizar falsos positivos. Referências fora da base ou apontamentos originais não revisados invalidam o parecer. Totais financeiros são calculados pelo Hub, não pelo modelo.
- A interpretação fica separada, sem criar ajustes, alterar lançamentos, enviar avisos ou concluir a auditoria. O consumo usa a política de cotas e orçamento existente, identificado como Auditoria · piloto de leitura e análise.
- Compete ao gestor validar contra documentos e extrato: coincidência entre duas leituras da mesma API não comprova conciliação bancária. Resultados reais do piloto serão registrados após sua execução.

## Verificação desta entrega

- 90 testes da Auditoria e APIs passaram, incluindo regras financeiras, permissões, programação, fechamento e preservação do relatório.
- TypeScript e ESLint passaram nos arquivos alterados.
- Conferência visual local das três telas, usando componentes reais e dados sintéticos, nos temas claro e escuro. Nenhuma consulta financeira ou chamada de IA foi feita nessa conferência.
- Publicação do visual autorizada pelo usuário em 20/12/2026. Confirmar a implantação na Vercel antes de considerar publicado; IA e nova leitura permanecem para o piloto de HB Rodrigues.
