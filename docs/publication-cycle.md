# Publicações e consumo

As alterações ficam em `main`. A Vercel deve acompanhar `production`, com builds habilitados apenas nessa branch. O workflow `Publicar lote em produção` promove main por avanço simples às 12h e 18h de segunda a sexta (Brasília). Sem commits novos, não solicita outro build. O GitHub pode atrasar tarefas agendadas; os horários são janelas, não garantia de execução no segundo exato.

Urgências: executar manualmente o mesmo workflow pela aba Actions, após testes e revisão. A promoção não significa publicação concluída: conferir o deploy Ready e a saúde do domínio principal. Nunca forçar a branch de produção. Reversões devem ser novos commits em main e uma publicação manual.

O projeto ativo é `fortuno-hub-7fvh`, domínio `app.hubsuporte.shop`. O secundário `fortuno-hub` deve ficar pausado e desconectado do Git. O bootstrap de produção consolida apenas os agendamentos auditados desses dois projetos no domínio principal, em transação. O encerramento dos cronômetros às 20h continua independente.

Mensagens: atualização da Central WhatsApp a cada 2 segundos, envios, anexos e webhooks preservados. Filas de envio, recuperação de senha, e-mails e relatórios agendados continuam no ciclo de um minuto. Sincronizações de apoio (gestão/Conta Azul, Notion, calendário, diretório, Fathom e manutenção Daily) passam por uma trava compartilhada de cinco minutos, com nova tentativa no minuto seguinte em caso de falha. Atualizações manuais permanecem disponíveis.

Consultas visuais: contatos/grupos a cada 30 segundos, solicitações de pagamento a cada minuto (eventos locais continuam imediatos), estatísticas e satisfação a cada cinco minutos. Status da conexão a cada minuto quando estável, mantendo dez segundos durante pareamento. Abas ocultas não fazem essas consultas de apoio.

Comparar o consumo por projeto e função após 48–72h; a economia real depende do tráfego. Não ativar pausa automática por orçamento no projeto principal, pois interromperia a operação.

Validação do ciclo: conferir o workflow concluído, o avanço de production e o deploy Ready da Vercel. Uma branch criada pela primeira execução pode exigir uma nova promoção antes de produzir um evento de atualização; não confundir a criação da branch com deploy publicado.
