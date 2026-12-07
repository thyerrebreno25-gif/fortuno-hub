# Publicações e consumo

As janelas são 12h e 18h de segunda a sexta, no horário de Brasília.
O fluxo `.github/workflows/release.yml` promove `main` para `production` sem
forçar referências. A Vercel do projeto principal acompanha `production`.

## Recuperação de atrasos

O agendador do GitHub não garante execução pontual e pode atrasar ou descartar
disparos em períodos de pico. Além dos disparos de abertura, há verificações nos
minutos 7, 27 e 47 entre 12h e 20h de Brasília, em dias úteis.

Cada verificação seleciona o último commit de `main` elegível até a abertura da
janela: 12h antes das 18h, ou 18h depois desse horário. Alterações feitas após a
abertura ficam para a próxima janela. Se o lote já estiver em produção, a
verificação termina sem promover a branch e sem solicitar novo build.

Uma publicação manual mais recente nunca é revertida pela recuperação. Branches
divergentes interrompem a publicação para revisão. Execuções concorrentes ficam
em fila; nenhum deploy é cancelado por uma tentativa de recuperação.

## Publicação manual e confirmação

O acionamento manual do workflow usa o `main` atual e permite correções urgentes
fora das janelas. Antes de publicar, confira os testes pertinentes, o histórico
de alterações e o diff. A promoção não comprova a implantação: confirme também
o status de sucesso/Ready da Vercel do projeto principal e o acesso ao domínio.
Reversões devem ser novos commits em `main` e uma publicação manual; nunca
force a branch de produção. Uma branch criada pela primeira execução pode
exigir uma nova promoção antes de produzir um evento de atualização: não
confunda a criação da branch com deploy publicado.

Os testes `node --test scripts/production-release.test.mjs` executam o próprio
script do workflow com respostas simuladas da API, cobrindo cortes de horário,
repetições, publicação manual, divergências e falhas da API.

As verificações de recuperação reduzem a dependência de um único disparo, mas
continuam sujeitas à disponibilidade do GitHub Actions. Elas não tornam o
agendador um serviço com garantia de horário exato.

## Consumo e operação

O projeto ativo é `fortuno-hub-7fvh`, domínio `app.hubsuporte.shop`. O secundário
`fortuno-hub` deve ficar pausado e desconectado do Git. O bootstrap de produção
consolida apenas os agendamentos auditados desses dois projetos no domínio
principal, em transação. O encerramento dos cronômetros às 20h continua independente.

Mensagens: atualização da Central WhatsApp a cada 2 segundos, envios, anexos e
webhooks preservados. Filas de envio, recuperação de senha, e-mails e relatórios
agendados continuam no ciclo de um minuto. Sincronizações de apoio (gestão/Conta
Azul, Notion, calendário, diretório, Fathom e manutenção Daily) passam por uma
trava compartilhada de cinco minutos, com nova tentativa no minuto seguinte em
caso de falha. Atualizações manuais permanecem disponíveis.

Consultas visuais: contatos/grupos a cada 30 segundos, solicitações de pagamento
a cada minuto (eventos locais continuam imediatos), estatísticas e satisfação a
cada cinco minutos. Status da conexão a cada minuto quando estável, mantendo
dez segundos durante pareamento. Abas ocultas não fazem essas consultas de apoio.

Comparar o consumo por projeto e função após 48–72h; a economia real depende do
tráfego. Não ativar pausa automática por orçamento no projeto principal, pois
interromperia a operação.
