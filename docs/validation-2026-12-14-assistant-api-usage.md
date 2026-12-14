# Assistente e APIs de IA — 14/12/2026

Lote validado localmente, sem geração paga de IA, envio de mensagens reais ou alteração de lançamentos financeiros.

## Comportamento

- Chat completo e flutuante usam os mesmos componentes e histórico. Contexto do cliente fica opcional; nome/CNPJ identifica o cliente, ambiguidades pedem confirmação. Três sugestões são locais e não chamam a API durante a digitação.
- Catálogo de orientação cobre todos os 28 módulos de permissão. Consultas de dados estão implementadas para 17 áreas: tarefas, e-mail, WhatsApp, obrigações, onboarding/offboarding, auditoria, colaboradores, agenda, importações, avisos, mapeamento, histórico, conexões, relatórios, Daily, campanhas e suporte.
- Consultas reconhecidas são determinísticas. IA interpreta perguntas fora dos padrões; elaboração de uma resposta interna é opcional. Não se promete reconhecer toda pergunta possível.
- Nome/CNPJ, carteira, organização, permissões por módulo e mudanças de escopo são revalidados antes de consultar e reaproveitar histórico. Notas privadas de atendimento não são incluídas.
- Conta Azul usa consultas específicas para saldo, abertos e inadimplência. Pagamentos parciais usam o remanescente informado; valores ausentes não viram zero. Limites de dados/tempo são explícitos. Notion exige origem vinculada ou correspondência segura; bases relacionadas precisam de filtro positivo para o cliente.
- Arquivos compatíveis seguem aos leitores por transferência local no navegador, vinculada à sessão, com validade de 15 minutos e consumo único. Tipos fora dos leitores não são tratados como importação concluída. Documentos ainda exigem revisão no módulo.

## Modelo e consumo

GPT-6 Luna é a política central de texto e prevalece sobre as antigas variáveis de modelo. Áudio preserva seu modelo específico.

Configurações → APIs de IA é restrito à administração e mede chamadas OpenAI da Assistente, anexos, apresentação de respostas, relatórios de reuniões, transcrições e mapeamento. Armazena somente metadados técnicos de consumo, sem prompts, respostas, chaves ou arquivos.

Teto inicial: 50 chamadas por organização/dia de Brasília, ajustável no painel. A Assistente também limita 30 perguntas com IA por usuário/dia, configurável no ambiente. Uma pergunta pode exigir várias chamadas; os limites são independentes. Reservas transacionais impedem ultrapassar o teto por concorrência. Verificação do modelo não gera texto nem consome tokens e fica registrada separadamente.

Somente OpenAI está conectável. Gemini/Claude são espaços de configuração futura; não há alternância fictícia nem troca de contas de Gmail, WhatsApp ou Conta Azul. A desativação bloqueia novas chamadas; respostas internas permanecem disponíveis.

Estimativa em USD se limita aos tokens padrão informados do modelo escolhido; áudio e adicionais não estão incluídos. Saldo financeiro não é inferido de cabeçalhos de cota. Histórico anterior de consumo da Assistente é separado e não é contado novamente.

## Verificação da conta OpenAI

Inspeção autorizada somente de leitura no portal: saldo US$ 0,00, sem concessões de crédito ou promoções e sem oferta de tokens gratuitos elegíveis. Nenhuma compra, mudança de compartilhamento ou criação de chave foi realizada. A existência de limites de requisições não representa crédito gratuito.

A geração real e sua cobrança só podem ser confirmadas com saldo e acesso ao modelo na conta da chave usada pelo Hub.

## Validação

- 242 testes em 26 arquivos passaram, cobrindo escopo, nomes ambíguos, períodos, consultas, posição financeira, falhas de API, chamadas limitadas, painel/API, modelos, reuniões e mapeamentos.
- Migração e SQL reais exercitados em PostgreSQL local isolado (PGlite): tabelas, revogação de acesso público, medição, reserva do teto e isolamento de organização.
- TypeScript sem erros; ESLint sem erros nos componentes e rotas da Assistente/painel.
- Prévia isolada no navegador validou chat completo/flutuante, três sugestões, painel de consumo e transferência de arquivo fictício entre Assistente e leitor. Sem conexão ao banco de produção ou OpenAI.
- Nenhum build local executado: scripts de bootstrap dependem do ambiente de implantação.
