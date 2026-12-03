# Atividades avulsas

A primeira atividade da lista é fixa e independente das rotinas. Cada colaborador vê seus clientes ativos de contas a pagar, contas a receber, carteira geral, gestão ou rotinas configuradas. Um cliente com mais de um vínculo aparece uma única vez. A gestão também vê os clientes sob sua responsabilidade. Não há prazo, anexo obrigatório nem participação nas metas de tarefas concluídas ou atrasadas.

O atalho do relógio no topo abre a carteira em qualquer página. Iniciar um cliente pausa o apontamento anterior do mesmo usuário, inclusive de uma tarefa normal. Iniciar uma tarefa normal também pausa o apontamento avulso. A operação é transacional e usa o mesmo bloqueio por usuário dos cronômetros existentes. Repetir o início do mesmo cliente preserva a sessão já aberta.

Cada sessão é gravada em `OperationAdHocTime`, separada por organização, usuário, cliente e dia de Brasília. Há apenas uma sessão avulsa aberta por organização/usuário. O acesso direto dos papéis públicos da API é revogado, e a tabela tem RLS. As APIs usam o usuário autenticado; não aceitam apontar em nome de outra pessoa.

Às 20h de Brasília (23h UTC), o job SQL `fortuno-ad-hoc-close` encerra as sessões. A rotina de manutenção da nuvem repete essa verificação a cada minuto. Consultas e cálculos também limitam o tempo ao corte de cada dia, mesmo se uma execução atrasar. O relógio do navegador não decide a duração registrada. Após as 20h, novos inícios são recusados. O dia seguinte tem uma nova contagem, sem apagar ou substituir os registros anteriores.

Uma mudança de carteira não apaga os apontamentos já realizados naquele dia; o cliente anterior fica disponível para consulta e pausa, sem permitir retomar um cliente que deixou a carteira. O consolidado da gestão permite filtrar o período, agrupa os clientes e mostra o tempo de cada colaborador. Gestores consultam seus próprios apontamentos e os de colaboradores diretamente vinculados. Os tempos também entram nas análises por cliente, colaborador, processo e equipe e nos relatórios diários, sem gerar conclusões ou pendências de tarefas fictícias.
