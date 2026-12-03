# Histórico e aviso diário

Toda alteração entregue à equipe deve ser registrada em `src/modules/releases/history.json`: correções, melhorias, implantações e ajustes, inclusive alterações pequenas. Use uma descrição clara do que muda para a pessoa, por área, sem dados de clientes, segredos ou detalhes internos de segurança.

Cada publicação acrescenta uma versão com ID único, título, `publishedAt` com fuso e uma lista completa de alterações. Preserve as versões anteriores, em ordem cronológica. Ao preparar um lote, atualize o horário antes da publicação. A checagem de build impede publicar código, assets, scripts ou migrações sem atualizar o histórico.

Execute `node scripts/check-release-notes.mjs --working-tree` antes do commit. A revisão do texto deve conferir todas as alterações do lote, não apenas o título do commit. A checagem garante a presença e o formato do registro; a completude da descrição depende dessa revisão.

O aviso aparece sobre a aba atual do Hub no primeiro acesso do dia, no horário de Brasília. O primeiro acesso fixa o intervalo: meia-noite de ontem até aquele instante. Todas as alterações do intervalo ficam disponíveis com rolagem; dias sem novidade mostram essa informação.

FECHAR remove o popup e o fundo escurecido imediatamente, preservando rota, formulários e posição da tela. A leitura é salva para a conta e sincronizada entre dispositivos. Se a conexão falhar, o navegador preserva a confirmação e tenta registrá-la no próximo acesso/foco, sem bloquear o trabalho.

O histórico permanente fica em **Meu perfil → Atualizações do Hub**. Somente membros autenticados da equipe acessam os registros; não há endpoint público. Leituras ficam na tabela interna `HubReleaseReceipt`, com escopo de organização/usuário/dia, RLS e sem acesso direto dos papéis da API pública.

## Acesso lembrado

O segundo fator libera este navegador por sete dias corridos após uma verificação TOTP recente. O token assinado exige a sessão válida do Supabase, usuário correto, cookie secreto HttpOnly do dispositivo e navegador correspondente. Consultas não prorrogam o prazo. Outro navegador, prazo vencido, logout e redefinição de senha exigem nova confirmação. A foto serve como atalho visual; não concede acesso sozinha.
