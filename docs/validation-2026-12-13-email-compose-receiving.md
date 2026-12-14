# E-mails: recebimento, acesso e nova mensagem — 13/12/2026

## Recebimento programado
A gestão define data e hora em Brasília. A configuração atende todas as caixas Gmail ativas da organização, é persistida no banco e usa a mesma concessão de sincronização para não disputar com uma importação em andamento. Mensagens existentes são mantidas. A nova consulta fica pausada até o início e não recupera o histórico anterior.

O filtro do Gmail usa época em segundos e o importador confere novamente internalDate com precisão de milissegundos. Consultas manuais, notificações e consultas periódicas passam pelo mesmo bloqueio. A consulta inicial percorre todas as páginas elegíveis; um cursor expirado mantém o mesmo limite temporal. Reconexão preserva a política.

## Operadores
O bootstrap fornece canConfigureEmails separado das permissões operacionais. OPERATOR e CLIENT não recebem indicadores ou menu administrativo, mesmo com canManage legado. Conexão, triagem, análise e ações globais também verificam papel e permissão no servidor.

## Nova mensagem
Escrever abre Para, Cc, Cco, assunto, cliente opcional, editor e assinatura. Enviados usa o histórico do autor e mantém acessíveis mensagens sem cliente, independentemente do filtro de carteira. Suporta vários destinatários e evita duplicidade entre campos. Cco é enviado pelo cabeçalho Bcc ao Gmail e não é copiado aos registros compartilhados do Hub.

O editor envia estrutura de texto validada no servidor; texto é escapado e somente formatação e URLs permitidas geram HTML. Anexos usam upload direto assinado para bucket privado, com conferência do tamanho antes do envio: até 15 MB por arquivo e 24 MB no total. Os arquivos confirmados continuam acessíveis pela rota autenticada da conversa.

Cada envio usa um rascunho de propriedade do autor e um Message-ID único. Uma gravação atômica antecede o contato com o Gmail. Resultado incerto gera conferência do envio original, sem nova transmissão automática. A confirmação do provedor é preservada antes do registro da conversa; um registro local interrompido pode ser concluído sem reenviar o e-mail.

## Validação
- 333 testes passaram no conjunto abrangente de atendimento e integrações; testes adicionais cobrem o horário com -03:00, pausa planejada e confirmações inválidas.
- Migração e consultas reais de preparação/remoção dos anexos foram executadas em PostgreSQL local via PGlite, incluindo isolamento do autor, limite total e RLS. Esse teste local fica em tmp e não adiciona dependência à aplicação.
- Testes Gmail são simulados. Nenhum e-mail real foi enviado para validação.
- Checagem de tipos e ESLint aplicadas ao lote.

Referências do transporte: [Envio Gmail](https://developers.google.com/workspace/gmail/api/guides/sending), [To, Cc e Bcc em messages.send](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send).

A configuração operacional solicitada será confirmada no Hub: início em 13/12/2026 às 23h59 de Brasília, equivalente a 14/12/2026 às 02h59 UTC.
