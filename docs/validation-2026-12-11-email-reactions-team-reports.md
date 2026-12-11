# Validação — e-mails, reações e resumos dos squads — 11/12/2026

## Carregamento dos e-mails

A tela atribuía `srcdoc` por referência a um iframe já montado com `srcDoc=""`. Essa mistura de atualização direta com a navegação inicial vazia permitia que a abertura terminasse sem conteúdo. O componente agora prepara o documento no navegador e monta o iframe com `srcDoc` controlado e completo. A leitura usa a mesma resposta do chamado; nenhuma consulta adicional ao Gmail foi criada.

Validação em Chrome, com o componente real num servidor Vite local e mensagens fictícias: primeiro clique mostrou o conteúdo completo; atualização de outro indicador preservou o documento; segundo e-mail e retorno ao primeiro carregaram sem etapas adicionais. Link HTTPS permaneceu disponível, link JavaScript ficou inativo e o script do conteúdo não conseguiu alterar o título da página. O sandbox continua sem scripts, mesma origem, formulários ou navegação da tela principal.

## Reações do WhatsApp

A normalização passa a reconhecer `content.key.ID`, a variante aninhada e identificadores com prefixo de conta. A busca mantém organização, conta conectada e conversa e aceita os identificadores legados da instância ou da API. Reação anterior à persistência da mensagem original permanece na fila durável para nova tentativa. A exibição e a atualização de `updatedAt` já existentes são preservadas, sem gerar mensagem, leitura pendente, chamado ou mudança de SLA.

Referência do formato: [documentação de mensagens da Uazapi](https://docs.uazapi.com/webhook/messages). Não foi realizado envio nem reação de teste em conversa real. Eventos antigos que já foram descartados pela integração não são reconstruídos artificialmente.

## Resumo das 13h por squad

Imagem separada por equipe, sem dashboard e sem totais ou detalhes da outra equipe. Os gestores presentes no cadastro do squad permanecem incluídos. Os números de e-mail são recalculados apenas das linhas daquele time, sem copiar saldos globais ou sem responsável. Feedbacks, reuniões e relações de clientes não integram o payload do resumo.

Destinos conferidos pelo seletor real do Google Chat:
- Elite do Fluxo → Squad EDF | Elite do Fluxo.
- Força Tática Financeira → Squad FTF | Força Tática Financeira.

A migração inicial limita a configuração à organização do destino de gestão já cadastrado nesta operação e não sobrescreve ajustes posteriores. Exige conta Google conectada e configurador ativo Master/Admin. Cada execução também confere as permissões atuais.

Entregas têm chave por organização, squad e dia; imagem e dados congelados, lease, repetição limitada e identificador de mensagem estável. Retentativas reutilizam o mesmo anexo e não repetem a entrega confirmada. Mudanças salvas após as 13h começam no próximo dia de envio. Não houve disparo real durante os testes.

As tabelas novas têm RLS e revogação de acesso direto dos papéis públicos. A configuração deriva organização e usuário da sessão e exige gestão com exportação. Destinos são validados no Google. Falhas entram no painel Conexões e nos avisos existentes.

## Prévia

Os arquivos `tmp/dec11-team-report/elite.png` e `forca.png` foram gerados pelo mesmo renderizador usado pelo envio. Contêm dados demonstrativos. A altura foi conferida para incluir as linhas dos colaboradores e o rodapé sem cortes.

## Verificações

- 115 testes em 14 arquivos passaram: normalização e persistência de reações, leitura e mesclagem da conversa, e-mail HTML, isolamento de equipes, PNGs reais, agendamento, retries, autorização e monitoramento.
- TypeScript completo, lint dos arquivos alterados, diff sem erros de whitespace e checagem do histórico: todos passaram.
- Build completo não executado localmente: os scripts de build aplicam preparação do banco de produção.
- Publicação prevista na próxima janela útil das 18h, mediante promoção automática de main.
