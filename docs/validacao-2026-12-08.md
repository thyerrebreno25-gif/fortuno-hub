# Validação local — lote de 08/12/2026

Este lote está em revisão local, sem publicação ou alteração do banco de produção.

## Como abrir

Inicie Next em desenvolvimento com FORTUNO_PREVIEW=1, uma DATABASE_URL local desconectada e a porta 3012, usando --webpack. Abra http://127.0.0.1:3012/validation-08-12. A rota existe somente em desenvolvimento; o desvio do proxy exige também localhost/127.0.0.1. Nenhuma API privada é liberada. Os exemplos usam os componentes reais com adaptadores em memória, sem enviar mensagens, convites ou documentos reais.

## Fluxos para validar

- Painel por colaborador: departamento e período, horas já registradas (incluindo avulsas), esforço restante estimado e capacidade de referência ajustável por dia útil. Quantidade de tarefas e entregas aparecem apenas como contexto, sem avaliação de produtividade ou ranking por volume. A previsão usa a mediana de atividades concluídas com apontamentos nos últimos 90 dias e exige pelo menos 3 amostras, priorizando o mesmo cliente/processo/departamento e depois o processo/departamento da carteira visível. Subtrai o tempo já aplicado. Atividades que já ultrapassaram a referência permanecem sem estimativa de esforço restante, para não simular capacidade livre. Sem histórico suficiente, o painel mostra totais parciais e não afirma folga. A prévia compara 10 tarefas rápidas (5h) e 5 demoradas (10h).
- Obrigações: abra um cliente, registre uma guia, conclua, peça desconsideração e teste a decisão da gestão. A configuração é por cliente; cada mês guarda seu estado e documentos.
- Impedimentos: selecione uma ou mais tarefas, informe o motivo e confirme. O motivo novo aparece no histórico; motivos antigos existentes em metadata.reason também são apresentados. Estado, pausa do cronômetro e histórico são uma única transação. Motivos que nunca foram gravados não podem ser reconstruídos.
- WhatsApp: pesquise novembro e abra um resultado fora do trecho recente. O retorno às mensagens recentes é explícito. Teste seta, lápis, marca-texto, cor, desfazer e imagem editada; não há envio na prévia.
- Reuniões: acrescente um participante somente nesta ou nesta e próximas. Reuniões anteriores/realizadas e notas próprias das ocorrências são preservadas. A troca rápida de responsável oferece o mesmo alcance.
- Campanhas: confira as 12 artes com ilustrações próprias e miniaturas, as festas de dezembro e o agendamento de comunicados públicos. O login mantém o formulário à direita e as campanhas à esquerda. Claro, Escuro e Natal usam o mesmo seletor do Hub.

## Dados e instalação após aprovação

A migração 20261208120000_operational_day_modules cria tabelas internas de obrigações e campanhas com RLS e privilégios públicos revogados. Está integrada ao ensure-management do build e ainda não foi executada nesta validação. Não executar npm run build como teste local, pois os scripts de instalação usam o banco configurado.

O regime é obtido pela sincronização existente do Notion (Regime tributário / Regime de tributação / Regime fiscal / Tributação). Campos ausentes ficam sem regime; não há inferência inventada. A primeira atualização real do Notion e descoberta de histórico do CA dependem das conexões existentes após instalação.

A descoberta de tributos lê quatro meses completos de títulos do CA, exige ocorrências em meses consecutivos, não substitui configurações manuais e limita a 5.000 títulos por cliente. O processamento usa a manutenção existente, um cliente por passagem, revisão mensal e retentativa em 24h se falhar. Não cria pagamentos no CA. A agenda de pesquisa e mensagens mantém sua cadência.

Folha, VT e VA têm o 5º dia útil como limite; os avisos à gestão começam no 3º. A contagem da folha inclui sábado e exclui domingo e feriados nacionais. Vencimentos são ajustáveis pela gestão e pela guia. DAS usa dia 20 e próximo dia bancário; FGTS/INSS usam dia 20 e anterior. Outros tributos identificados pedem vencimento conforme guia, sem presumir regras por regime. O cálculo fiscal deste lote considera feriados nacionais; feriados locais exigem conferência e ajuste do vencimento pela gestão; encerramentos internos da operação não alteram automaticamente vencimentos legais.

Documentos enviados são privados (PDF/PNG/JPEG até 4 MB); referências de e-mail/WhatsApp exigem o mesmo cliente e organização. Não há URL pública nova para guias.

## Limite da API bancária do Conta Azul

A documentação oficial informa que integração bancária, extrato e conciliação são funções do Conta Azul Pro. A API de contas financeiras não documenta um status de conexão por conta. Por isso este lote não apresenta contas cadastradas como se fossem integrações conectadas. Não houve consulta real a status bancário de cliente nesta validação.

Fontes: https://ajuda.contaazul.com/hc/pt-br/articles/45613146369933 e https://developers.contaazul.com/open-api-docs/open-api-finance/conta-financeira.

Referências de vencimentos: FAQ do Ministério do Trabalho (salário até 5º dia útil, sábado na contagem), Perguntão do Simples Nacional (DAS), FAQ FGTS Digital. Revisar regras específicas de guias e do cliente antes de usar vencimentos fiscais como decisão financeira.
